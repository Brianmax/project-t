import { useState, useEffect, useCallback, useMemo } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  DoorOpen,
  Layers,
  BedDouble,
  Zap,
  Droplets,
  Calendar,
  Plus,
  Receipt,
  Mail,
  Phone,
  Pencil,
  Trash2,
  AlertTriangle,
  History,
  UserPlus,
  DollarSign,
} from 'lucide-react';
import { apiFetch, apiPost, apiPatch, apiDelete } from '../lib/api';
import { PageSkeleton, TableSkeleton } from '../components/Skeleton';
import EmptyState from '../components/EmptyState';
import Modal from '../components/Modal';
import { showSuccess, showError } from '../lib/toast';
import { formatDate } from '../lib/utils';

import {
  inputCls,
  btnCls,
  tableContainerCls,
  tableHeaderCls,
  tableHeaderCellCls,
  tableRowCls,
  tableCellCls,
} from '../lib/styles';
import DatePicker from '../components/DatePicker';

interface Property {
  id: string;
  name: string;
}

interface Department {
  id: string;
  name: string;
  floor: number;
  numberOfRooms: number;
  isAvailable: boolean;
  propertyId?: string;
  property?: Property;
}

interface DepartmentMeter {
  id: string;
  meterType: 'light' | 'water';
  department: Department;
}

interface ConsumptionData {
  light: {
    consumption: number;
    cost: number;
    lastReading: number | null;
    prevReading: number | null;
  };
  water: {
    consumption: number;
    cost: number;
    lastReading: number | null;
    prevReading: number | null;
  };
}

interface MeterReading {
  id: string;
  reading: number;
  date: string;
  billingMonth: number | null;
  billingYear: number | null;
  departmentMeter: DepartmentMeter;
  departmentMeterId: string;
}

interface Tenant {
  id: string;
  name: string;
  email: string | null;
  phone: string;
  documentId: string;
}

interface Contract {
  id: string;
  startDate: string;
  endDate: string;
  rentAmount: number;
  departmentId: string;
  status: 'active' | 'terminated';
  tenant: Tenant;
}

interface TerminationSummary {
  contractId: string;
  actualDepartureDate: string;
  apartmentCondition: string | null;
}

const MONTH_NAMES = [
  'Enero',
  'Febrero',
  'Marzo',
  'Abril',
  'Mayo',
  'Junio',
  'Julio',
  'Agosto',
  'Septiembre',
  'Octubre',
  'Noviembre',
  'Diciembre',
];

export default function DepartmentDashboard() {
  const { id } = useParams<{ id: string }>();
  const departmentId = id!;
  const navigate = useNavigate();

  const [department, setDepartment] = useState<Department | null>(null);
  const [contracts, setContracts] = useState<Contract[]>([]);
  const [activeContract, setActiveContract] = useState<Contract | null>(null);
  const [meters, setMeters] = useState<DepartmentMeter[]>([]);
  const [consumption, setConsumption] = useState<ConsumptionData | null>(null);
  const [readings, setReadings] = useState<MeterReading[]>([]);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyLoaded, setHistoryLoaded] = useState(false);
  const [loading, setLoading] = useState(true);

  const [contractHistoryOpen, setContractHistoryOpen] = useState(false);
  const [terminationsByContract, setTerminationsByContract] = useState<
    Record<string, TerminationSummary | null>
  >({});

  // Reading creation modal
  const [lightValue, setLightValue] = useState('');
  const [waterValue, setWaterValue] = useState('');
  const [readingDate, setReadingDate] = useState(() =>
    new Date().toISOString().slice(0, 10),
  );
  const [submitting, setSubmitting] = useState(false);
  const [readingModalOpen, setReadingModalOpen] = useState(false);

  // Reading edit modal
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editValue, setEditValue] = useState('');
  const [editDate, setEditDate] = useState('');
  const [editSubmitting, setEditSubmitting] = useState(false);

  // Add missing reading modal
  const [addMissing, setAddMissing] = useState<{
    type: 'light' | 'water';
    month: number;
    year: number;
  } | null>(null);
  const [addMissingValue, setAddMissingValue] = useState('');
  const [addMissingDate, setAddMissingDate] = useState('');
  const [addMissingSubmitting, setAddMissingSubmitting] = useState(false);

  // Edit / Delete department modals
  const [properties, setProperties] = useState<Property[]>([]);
  const [editDeptOpen, setEditDeptOpen] = useState(false);
  const [deptName, setDeptName] = useState('');
  const [deptFloor, setDeptFloor] = useState('');
  const [deptRooms, setDeptRooms] = useState('');
  const [deptPropertyId, setDeptPropertyId] = useState('');
  const [editDeptSubmitting, setEditDeptSubmitting] = useState(false);

  const [deleteDeptOpen, setDeleteDeptOpen] = useState(false);
  const [deleteDeptSubmitting, setDeleteDeptSubmitting] = useState(false);

  // Assign tenant / create contract modal (when vacant)
  const [assignModalOpen, setAssignModalOpen] = useState(false);
  const [allTenants, setAllTenants] = useState<Tenant[]>([]);
  const [selectedTenantId, setSelectedTenantId] = useState('');
  const [contractStart, setContractStart] = useState(() =>
    new Date().toISOString().slice(0, 10),
  );
  const [contractEnd, setContractEnd] = useState('');
  const [contractRent, setContractRent] = useState('');
  const [contractAdvance, setContractAdvance] = useState('');
  const [contractGuarantee, setContractGuarantee] = useState('');
  const [assignSubmitting, setAssignSubmitting] = useState(false);

  // Adding a missing meter
  const [addingMeterType, setAddingMeterType] = useState<
    'light' | 'water' | null
  >(null);

  const fetchData = useCallback(
    () =>
      Promise.all([
        apiFetch<Department>(`/departments/${departmentId}`),
        apiFetch<DepartmentMeter[]>(
          `/department-meters?departmentId=${departmentId}`,
        ),
        apiFetch<ConsumptionData>(`/departments/${departmentId}/consumption`),
        apiFetch<Contract[]>(`/contracts?departmentId=${departmentId}`),
      ])
        .then(([dept, deptMeters, cons, deptContracts]) => {
          setDepartment(dept);
          setContracts(deptContracts);

          const today = new Date().toISOString().slice(0, 10);
          const activeList = deptContracts
            .filter((c) => c.status === 'active' && c.tenant)
            .sort((a, b) => b.endDate.localeCompare(a.endDate));
          const contract =
            activeList.find((c) => c.endDate.slice(0, 10) >= today) ??
            activeList[0] ??
            null;
          setActiveContract(contract);

          setMeters(deptMeters);
          setConsumption(cons);
        })
        .catch(() =>
          showError('No se pudieron cargar los datos del departamento'),
        )
        .finally(() => setLoading(false)),
    [departmentId],
  );

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  useEffect(() => {
    setReadings([]);
    setHistoryOpen(false);
    setHistoryLoaded(false);
    setHistoryLoading(false);
    setContractHistoryOpen(false);
    setTerminationsByContract({});
  }, [departmentId]);

  const pastContracts = useMemo(
    () =>
      contracts
        .filter((c) => c.id !== activeContract?.id)
        .sort((a, b) => b.endDate.localeCompare(a.endDate)),
    [contracts, activeContract],
  );

  useEffect(() => {
    if (!contractHistoryOpen || pastContracts.length === 0) return;
    const missing = pastContracts.filter(
      (c) =>
        c.status === 'terminated' && !(c.id in terminationsByContract),
    );
    if (missing.length === 0) return;

    Promise.all(
      missing.map(async (c) => {
        try {
          const t = await apiFetch<TerminationSummary | null>(
            `/contracts/${c.id}/termination`,
          );
          return [c.id, t] as const;
        } catch {
          return [c.id, null] as const;
        }
      }),
    ).then((entries) => {
      setTerminationsByContract((prev) => ({
        ...prev,
        ...Object.fromEntries(entries),
      }));
    });
  }, [contractHistoryOpen, pastContracts, terminationsByContract]);

  const fetchReadingsHistory = useCallback(async () => {
    if (meters.length === 0) {
      setReadings([]);
      setHistoryLoaded(true);
      return;
    }
    setHistoryLoading(true);
    try {
      const deptReadings = await apiFetch<MeterReading[]>(
        `/meter-readings?departmentId=${departmentId}`,
      );
      deptReadings.sort((a, b) => b.date.localeCompare(a.date));
      setReadings(deptReadings);
      setHistoryLoaded(true);
    } catch {
      showError('Error al cargar historial de lecturas');
    } finally {
      setHistoryLoading(false);
    }
  }, [departmentId, meters.length]);

  useEffect(() => {
    if (historyOpen && !historyLoaded && !historyLoading) {
      void fetchReadingsHistory();
    }
  }, [historyOpen, historyLoaded, historyLoading, fetchReadingsHistory]);

  const lightMeter = meters.find((m) => m.meterType === 'light');
  const waterMeter = meters.find((m) => m.meterType === 'water');

  const lightLastReading = consumption?.light.lastReading ?? null;
  const waterLastReading = consumption?.water.lastReading ?? null;

  const lightError =
    lightValue !== '' &&
    lightLastReading !== null &&
    Number(lightValue) < lightLastReading
      ? `Debe ser mayor a la lectura anterior (${lightLastReading})`
      : null;

  const waterError =
    waterValue !== '' &&
    waterLastReading !== null &&
    Number(waterValue) < waterLastReading
      ? `Debe ser mayor a la lectura anterior (${waterLastReading})`
      : null;

  const submitReadings = async (e: React.FormEvent) => {
    e.preventDefault();
    if ((!lightValue && !waterValue) || lightError || waterError) return;
    setSubmitting(true);
    try {
      const posts: Promise<unknown>[] = [];
      if (lightMeter && lightValue) {
        posts.push(
          apiPost('/meter-readings', {
            reading: Number(lightValue),
            date: readingDate,
            departmentMeterId: lightMeter.id,
          }),
        );
      }
      if (waterMeter && waterValue) {
        posts.push(
          apiPost('/meter-readings', {
            reading: Number(waterValue),
            date: readingDate,
            departmentMeterId: waterMeter.id,
          }),
        );
      }
      await Promise.all(posts);
      setLightValue('');
      setWaterValue('');
      setReadingModalOpen(false);
      await fetchData();
      if (historyLoaded) await fetchReadingsHistory();
      showSuccess('Lecturas registradas exitosamente');
    } catch {
      showError('Error al registrar lecturas');
    } finally {
      setSubmitting(false);
    }
  };

  const openEdit = (readingId: string, value: number, date: string) => {
    setEditingId(readingId);
    setEditValue(String(value));
    setEditDate(date.slice(0, 10));
  };

  const handleEditSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingId) return;
    setEditSubmitting(true);
    try {
      await apiFetch(`/meter-readings/${editingId}`, {
        method: 'PATCH',
        body: JSON.stringify({ reading: Number(editValue), date: editDate }),
      });
      setEditingId(null);
      await fetchReadingsHistory();
      await fetchData();
      showSuccess('Lectura actualizada exitosamente');
    } catch {
      showError('Error al actualizar la lectura');
    } finally {
      setEditSubmitting(false);
    }
  };

  const openAddMissing = (
    type: 'light' | 'water',
    month: number,
    year: number,
  ) => {
    const lastDay = new Date(year, month + 1, 0).getDate();
    setAddMissingDate(
      `${year}-${String(month + 1).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`,
    );
    setAddMissingValue('');
    setAddMissing({ type, month, year });
  };

  const handleAddMissingSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!addMissing || !addMissingValue) return;
    const meter = addMissing.type === 'light' ? lightMeter : waterMeter;
    if (!meter) return;
    setAddMissingSubmitting(true);
    try {
      await apiPost('/meter-readings', {
        reading: Number(addMissingValue),
        date: addMissingDate,
        departmentMeterId: meter.id,
      });
      setAddMissing(null);
      await fetchReadingsHistory();
      await fetchData();
      showSuccess('Lectura agregada exitosamente');
    } catch {
      showError('Error al agregar lectura');
    } finally {
      setAddMissingSubmitting(false);
    }
  };

  const openEditDepartmentModal = async () => {
    if (!department) return;
    setDeptName(department.name);
    setDeptFloor(String(department.floor));
    setDeptRooms(String(department.numberOfRooms));
    setDeptPropertyId(department.property?.id ?? department.propertyId ?? '');
    setEditDeptOpen(true);
    if (properties.length === 0) {
      try {
        const props = await apiFetch<Property[]>('/properties');
        setProperties(props);
      } catch {
        // ignore; fallback to current property
      }
    }
  };

  const handleEditDepartmentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!department || !deptName.trim() || deptFloor === '' || deptRooms === '')
      return;
    setEditDeptSubmitting(true);
    try {
      const updated = await apiPatch<Department>(
        `/departments/${department.id}`,
        {
          name: deptName.trim(),
          floor: Number(deptFloor),
          numberOfRooms: Number(deptRooms),
          ...(deptPropertyId ? { propertyId: deptPropertyId } : {}),
        },
      );
      setDepartment(updated);
      setEditDeptOpen(false);
      showSuccess('Departamento actualizado exitosamente');
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg.includes('already exists')) {
        showError('Ya existe un departamento con ese nombre en esta propiedad');
      } else {
        showError('Error al actualizar el departamento');
      }
    } finally {
      setEditDeptSubmitting(false);
    }
  };

  const handleDeleteDepartment = async () => {
    if (!department) return;
    setDeleteDeptSubmitting(true);
    try {
      await apiDelete(`/departments/${department.id}`);
      showSuccess('Departamento eliminado exitosamente');
      navigate(
        department.property
          ? `/properties/${department.property.id}`
          : '/departments',
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg.includes('associated contract')) {
        showError(
          'No se puede eliminar un departamento que tiene contratos asociados',
        );
      } else {
        showError('Error al eliminar el departamento');
      }
      setDeleteDeptOpen(false);
    } finally {
      setDeleteDeptSubmitting(false);
    }
  };

  const openAssignModal = async () => {
    setSelectedTenantId('');
    setContractStart(new Date().toISOString().slice(0, 10));
    setContractEnd('');
    setContractRent('');
    setContractAdvance('');
    setContractGuarantee('');
    setAssignModalOpen(true);
    if (allTenants.length === 0) {
      try {
        const list = await apiFetch<Tenant[]>('/tenants');
        setAllTenants(list);
      } catch {
        showError('No se pudieron cargar los inquilinos');
      }
    }
  };

  const handleAssignContract = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTenantId || !contractStart || !contractEnd || !contractRent) {
      return;
    }
    setAssignSubmitting(true);
    try {
      await apiPost('/contracts', {
        tenantId: selectedTenantId,
        departmentId,
        startDate: contractStart,
        endDate: contractEnd,
        rentAmount: Number(contractRent),
        advancePayment: Number(contractAdvance) || 0,
        guaranteeDeposit: Number(contractGuarantee) || 0,
      });
      setAssignModalOpen(false);
      await fetchData();
      showSuccess('Contrato creado exitosamente');
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg.includes('startDate')) {
        showError('La fecha de inicio debe ser anterior o igual a la fecha fin');
      } else {
        showError('Error al crear el contrato');
      }
    } finally {
      setAssignSubmitting(false);
    }
  };

  const handleAddMissingMeter = async (type: 'light' | 'water') => {
    setAddingMeterType(type);
    try {
      await apiPost('/department-meters', {
        meterType: type,
        departmentId,
      });
      await fetchData();
      showSuccess(
        `Medidor de ${type === 'light' ? 'luz' : 'agua'} agregado exitosamente`,
      );
    } catch {
      showError('Error al agregar medidor');
    } finally {
      setAddingMeterType(null);
    }
  };

  const openReadingModal = () => {
    setLightValue('');
    setWaterValue('');
    setReadingDate(new Date().toISOString().slice(0, 10));
    setReadingModalOpen(true);
  };
  const handleBillingClick = () => {
    navigate(`/departments/${departmentId}/billing`);
  };
  const meterTypeById = useMemo(
    () => new Map(meters.map((m) => [m.id, m.meterType])),
    [meters],
  );
  const monthlyReadings = useMemo(() => {
    type Row = {
      key: string;
      year: number;
      month: number;
      label: string;
      light: number | null;
      water: number | null;
      lightDate: string | null;
      waterDate: string | null;
      lightId: string | null;
      waterId: string | null;
    };

    const getBillingMonth = (
      r: MeterReading,
    ): { year: number; month: number } | null => {
      if (r.billingMonth != null && r.billingYear != null) {
        return { year: r.billingYear, month: r.billingMonth - 1 };
      }
      const rawDate = String(r.date ?? '');
      const match = rawDate.match(/^(\d{4})-(\d{2})-(\d{2})/);
      if (!match) return null;
      let y = Number(match[1]);
      let m = Number(match[2]) - 1;
      const day = Number(match[3]);
      if (day === 1) {
        m -= 1;
        if (m < 0) {
          m = 11;
          y -= 1;
        }
      }
      return { year: y, month: m };
    };

    const grouped = new Map<string, Row>();

    for (const r of readings) {
      const bm = getBillingMonth(r);
      if (!bm) continue;
      const meterType =
        r.departmentMeter?.meterType ?? meterTypeById.get(r.departmentMeterId);
      if (!meterType) continue;

      const rawDate = String(r.date ?? '');
      const dateKey = rawDate.slice(0, 10);
      const billingKey = `${bm.year}-${bm.month}`;
      const rowKey = `${billingKey}__${dateKey}`;

      if (!grouped.has(rowKey)) {
        grouped.set(rowKey, {
          key: rowKey,
          year: bm.year,
          month: bm.month,
          label: `${MONTH_NAMES[bm.month]} ${bm.year} (${dateKey})`,
          light: null,
          water: null,
          lightDate: null,
          waterDate: null,
          lightId: null,
          waterId: null,
        });
      }

      const row = grouped.get(rowKey)!;
      if (meterType === 'light') {
        row.light = Number(r.reading);
        row.lightDate = rawDate;
        row.lightId = r.id;
      } else if (meterType === 'water') {
        row.water = Number(r.reading);
        row.waterDate = rawDate;
        row.waterId = r.id;
      }
    }

    return Array.from(grouped.values()).sort(
      (a, b) =>
        b.year - a.year || b.month - a.month || b.key.localeCompare(a.key),
    );
  }, [readings, meterTypeById]);

  if (loading) return <PageSkeleton />;

  if (!department) {
    return (
      <div className="animate-fade-in">
        <EmptyState
          icon={DoorOpen}
          title="Departamento no encontrado"
          description="El departamento solicitado no existe."
        />
        <div className="text-center mt-4">
          <Link
            to="/properties"
            className="text-primary-600 hover:underline text-sm"
          >
            Volver a Propiedades
          </Link>
        </div>
      </div>
    );
  }

  const today = new Date().toISOString().slice(0, 10);
  const isContractExpired =
    Boolean(activeContract) &&
    activeContract!.endDate.slice(0, 10) < today;

  return (
    <div className="animate-fade-in max-w-5xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center gap-4 mb-6">
        <Link
          to={
            department.property
              ? `/properties/${department.property.id}`
              : '/departments'
          }
          className="w-10 h-10 rounded-xl bg-surface-raised flex items-center justify-center text-on-surface-medium hover:bg-surface-raised hover:text-on-surface-strong transition-all duration-150 flex-shrink-0"
        >
          <ArrowLeft size={20} />
        </Link>
        <div className="min-w-0 flex-1">
          <h1 className="text-2xl font-bold text-on-surface tracking-tight truncate">
            {department.name}
          </h1>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] text-on-surface-muted mt-0.5">
            {department.property && (
              <Link
                to={`/properties/${department.property.id}`}
                className="hover:text-primary-600 transition-colors"
              >
                {department.property.name}
              </Link>
            )}
            <div className="flex items-center gap-1.5">
              <Layers size={14} />
              Piso {department.floor}
            </div>
            <div className="flex items-center gap-1.5">
              <BedDouble size={14} />
              {department.numberOfRooms} hab.
            </div>
            <span
              className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ring-1 ${department.isAvailable ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 ring-emerald-200/50 dark:ring-emerald-700/40' : 'bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 ring-red-200/50 dark:ring-red-700/40'}`}
            >
              {department.isAvailable ? 'Disponible' : 'Ocupado'}
            </span>
          </div>
        </div>
        <div className="flex items-center gap-2 flex-shrink-0">
          <button
            type="button"
            onClick={() => void openEditDepartmentModal()}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-sm font-medium rounded-xl bg-surface-raised hover:bg-surface-alt text-on-surface-medium hover:text-on-surface transition-all duration-150"
            title="Editar departamento"
          >
            <Pencil size={15} />
            <span className="hidden sm:inline">Editar</span>
          </button>
          <button
            type="button"
            onClick={() => setDeleteDeptOpen(true)}
            disabled={contracts.length > 0}
            className="inline-flex items-center justify-center w-9 h-9 rounded-xl bg-surface-raised text-on-surface-medium hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 disabled:opacity-40 disabled:cursor-not-allowed transition-all duration-150"
            title={
              contracts.length > 0
                ? 'No se puede eliminar: tiene contratos asociados'
                : 'Eliminar departamento'
            }
          >
            <Trash2 size={15} />
          </button>
          {activeContract?.tenant && (
            <button
              type="button"
              onClick={handleBillingClick}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium rounded-xl bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-900/50 ring-1 ring-blue-200/50 dark:ring-blue-700/40 transition-all duration-150"
            >
              <Receipt size={16} />
              Facturacion
            </button>
          )}
        </div>
      </div>

      {activeContract?.tenant ? (
        <div className="bg-surface rounded-2xl border border-border p-5 shadow-sm mb-8">
          <div className="flex items-center justify-between gap-3 mb-3">
            <h2 className="text-lg font-semibold text-on-surface-strong">
              Inquilino Actual
            </h2>
            {isContractExpired && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-amber-100 dark:bg-amber-900/40 text-amber-800 dark:text-amber-300 ring-1 ring-amber-200/60 dark:ring-amber-700/40">
                <AlertTriangle size={12} />
                Contrato vencido — pendiente renovar o terminar
              </span>
            )}
          </div>
          <div className="flex items-center gap-4">
            <div className="w-12 h-12 rounded-full bg-emerald-100 dark:bg-emerald-900/40 ring-1 ring-emerald-200/50 dark:ring-emerald-700/40 flex items-center justify-center text-emerald-700 dark:text-emerald-300 font-bold text-lg flex-shrink-0">
              {activeContract.tenant.name.charAt(0).toUpperCase()}
            </div>
            <div className="min-w-0 flex-1">
              <Link
                to={`/tenants/${activeContract.tenant.id}`}
                className="font-semibold text-on-surface hover:text-primary-600 hover:underline"
              >
                {activeContract.tenant.name}
              </Link>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 mt-1 text-[13px] text-on-surface-muted">
                {activeContract.tenant.email && (
                  <div className="flex items-center gap-1.5">
                    <Mail size={13} className="text-on-surface-faint" />
                    {activeContract.tenant.email}
                  </div>
                )}
                <div className="flex items-center gap-1.5">
                  <Phone size={13} className="text-on-surface-faint" />
                  {activeContract.tenant.phone}
                </div>
                <div className="flex items-center gap-1.5">
                  <Calendar size={13} className="text-on-surface-faint" />
                  {formatDate(activeContract.startDate)} —{' '}
                  {formatDate(activeContract.endDate)}
                </div>
                <div className="flex items-center gap-1.5">
                  <DollarSign size={13} className="text-on-surface-faint" />
                  S/ {Number(activeContract.rentAmount).toFixed(2)} / mes
                </div>
              </div>
            </div>
          </div>
        </div>
      ) : (
        department.isAvailable && (
          <div className="bg-surface rounded-2xl border border-dashed border-border p-5 mb-8 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-semibold text-on-surface-strong">
                Departamento disponible
              </h2>
              <p className="text-[13px] text-on-surface-muted mt-0.5">
                Actualmente no tiene un contrato activo asignado.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void openAssignModal()}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-xl bg-primary-600 hover:bg-primary-700 text-white shadow-sm shadow-primary-600/20 transition-all duration-150 self-start sm:self-auto"
            >
              <UserPlus size={15} />
              Asignar Inquilino
            </button>
          </div>
        )
      )}

      <div className="flex items-center justify-between gap-3 mb-3">
        <h2 className="text-lg font-semibold text-on-surface-strong">
          Consumo Actual
        </h2>
        <div className="flex items-center gap-2">
          {!lightMeter && (
            <button
              type="button"
              disabled={addingMeterType === 'light'}
              onClick={() => void handleAddMissingMeter('light')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 ring-1 ring-amber-200/60 dark:ring-amber-700/40 hover:bg-amber-100 transition-colors disabled:opacity-50"
            >
              <Plus size={13} />
              Medidor Luz
            </button>
          )}
          {!waterMeter && (
            <button
              type="button"
              disabled={addingMeterType === 'water'}
              onClick={() => void handleAddMissingMeter('water')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 ring-1 ring-blue-200/60 dark:ring-blue-700/40 hover:bg-blue-100 transition-colors disabled:opacity-50"
            >
              <Plus size={13} />
              Medidor Agua
            </button>
          )}
          {(lightMeter || waterMeter) && (
            <button
              type="button"
              onClick={openReadingModal}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-surface-raised text-on-surface-medium hover:text-on-surface-strong transition-all duration-150"
            >
              <Plus size={14} />
              Nueva Lectura
            </button>
          )}
        </div>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-8">
        <div className="bg-surface rounded-2xl border border-border p-5 shadow-sm">
          <div className="flex items-center gap-2 mb-3">
            <div className="w-9 h-9 rounded-xl bg-amber-50 dark:bg-amber-950/40 ring-1 ring-amber-100 dark:ring-amber-800/40 flex items-center justify-center">
              <Zap size={18} className="text-amber-600 dark:text-amber-400" />
            </div>
            <h3 className="font-semibold text-on-surface">Luz</h3>
          </div>
          {!lightMeter ? (
            <p className="text-[13px] text-on-surface-faint">
              Sin medidor de luz asignado
            </p>
          ) : consumption && consumption.light.prevReading !== null ? (
            <div className="space-y-1 text-sm">
              <div className="flex justify-between">
                <span className="text-[13px] text-on-surface-muted">
                  Consumo
                </span>
                <span className="font-medium text-on-surface">
                  {consumption.light.consumption} u
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[13px] text-on-surface-muted">Costo</span>
                <span className="font-medium text-emerald-600 dark:text-emerald-400">
                  S/ {consumption.light.cost.toFixed(2)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[13px] text-on-surface-muted">
                  Ultima lectura
                </span>
                <span className="font-medium text-on-surface">
                  {consumption.light.lastReading}
                </span>
              </div>
            </div>
          ) : (
            <p className="text-[13px] text-on-surface-faint">
              Sin lecturas suficientes
            </p>
          )}
        </div>

        <div className="bg-surface rounded-2xl border border-border p-5 shadow-sm">
          <div className="flex items-center gap-2 mb-3">
            <div className="w-9 h-9 rounded-xl bg-blue-50 dark:bg-blue-950/40 ring-1 ring-blue-100 dark:ring-blue-800/40 flex items-center justify-center">
              <Droplets
                size={18}
                className="text-blue-600 dark:text-blue-400"
              />
            </div>
            <h3 className="font-semibold text-on-surface">Agua</h3>
          </div>
          {!waterMeter ? (
            <p className="text-[13px] text-on-surface-faint">
              Sin medidor de agua asignado
            </p>
          ) : consumption && consumption.water.prevReading !== null ? (
            <div className="space-y-1 text-sm">
              <div className="flex justify-between">
                <span className="text-[13px] text-on-surface-muted">
                  Consumo
                </span>
                <span className="font-medium text-on-surface">
                  {consumption.water.consumption} u
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[13px] text-on-surface-muted">Costo</span>
                <span className="font-medium text-emerald-600 dark:text-emerald-400">
                  S/ {consumption.water.cost.toFixed(2)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[13px] text-on-surface-muted">
                  Ultima lectura
                </span>
                <span className="font-medium text-on-surface">
                  {consumption.water.lastReading}
                </span>
              </div>
            </div>
          ) : (
            <p className="text-[13px] text-on-surface-faint">
              Sin lecturas suficientes
            </p>
          )}
        </div>
      </div>

      {!lightMeter && !waterMeter && (
        <div className="mb-8">
          <EmptyState
            icon={DoorOpen}
            title="Sin medidores"
            description="Este departamento no tiene medidores asignados. Usa los botones superiores para agregarlos."
          />
        </div>
      )}

      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 className="text-lg font-semibold text-on-surface-strong">
          Historial de Lecturas
        </h2>
        <button
          type="button"
          onClick={() => setHistoryOpen((prev) => !prev)}
          className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-surface-raised text-on-surface-medium hover:bg-surface-raised transition-all duration-150"
        >
          {historyOpen ? 'Ocultar historial' : 'Ver historial'}
        </button>
      </div>
      {historyOpen &&
        (historyLoading ? (
          <div className="mb-8">
            <TableSkeleton rows={6} cols={3} />
          </div>
        ) : monthlyReadings.length === 0 ? (
          <div className="mb-8">
            <EmptyState
              icon={DoorOpen}
              title="Sin lecturas"
              description="No hay lecturas registradas para este departamento."
            />
          </div>
        ) : (
          <div className={`mb-8 ${tableContainerCls}`}>
            <table className="w-full text-sm">
              <thead>
                <tr className={tableHeaderCls}>
                  <th className={tableHeaderCellCls}>Mes</th>
                  <th className="text-right px-4 md:px-5 py-3 text-[13px] font-semibold text-on-surface-medium uppercase tracking-wider whitespace-nowrap">
                    Luz
                  </th>
                  <th className="text-right px-4 md:px-5 py-3 text-[13px] font-semibold text-on-surface-medium uppercase tracking-wider whitespace-nowrap">
                    Agua
                  </th>
                </tr>
              </thead>
              <tbody>
                {monthlyReadings.map((row) => (
                  <tr key={row.key} className={tableRowCls}>
                    <td className={`${tableCellCls} text-on-surface-medium`}>
                      {row.label}
                    </td>
                    <td className={`${tableCellCls} text-right`}>
                      {row.light !== null ? (
                        <span className="inline-flex items-center justify-end gap-2">
                          <span className="font-semibold text-on-surface">
                            {row.light}
                          </span>
                          <button
                            onClick={() =>
                              openEdit(row.lightId!, row.light!, row.lightDate!)
                            }
                            className="inline-flex items-center justify-center w-6 h-6 rounded-md bg-surface-raised hover:bg-surface-alt text-on-surface-medium hover:text-on-surface-strong transition-colors"
                            title="Editar lectura de luz"
                          >
                            <Pencil size={11} />
                          </button>
                        </span>
                      ) : lightMeter ? (
                        <button
                          onClick={() =>
                            openAddMissing('light', row.month, row.year)
                          }
                          className="inline-flex items-center justify-center w-6 h-6 rounded-md bg-surface-raised hover:bg-surface-alt text-on-surface-medium hover:text-on-surface-strong transition-colors"
                          title="Agregar lectura de luz"
                        >
                          <Plus size={11} />
                        </button>
                      ) : (
                        '-'
                      )}
                    </td>
                    <td className={`${tableCellCls} text-right`}>
                      {row.water !== null ? (
                        <span className="inline-flex items-center justify-end gap-2">
                          <span className="font-semibold text-on-surface">
                            {row.water}
                          </span>
                          <button
                            onClick={() =>
                              openEdit(row.waterId!, row.water!, row.waterDate!)
                            }
                            className="inline-flex items-center justify-center w-6 h-6 rounded-md bg-surface-raised hover:bg-surface-alt text-on-surface-medium hover:text-on-surface-strong transition-colors"
                            title="Editar lectura de agua"
                          >
                            <Pencil size={11} />
                          </button>
                        </span>
                      ) : waterMeter ? (
                        <button
                          onClick={() =>
                            openAddMissing('water', row.month, row.year)
                          }
                          className="inline-flex items-center justify-center w-6 h-6 rounded-md bg-surface-raised hover:bg-surface-alt text-on-surface-medium hover:text-on-surface-strong transition-colors"
                          title="Agregar lectura de agua"
                        >
                          <Plus size={11} />
                        </button>
                      ) : (
                        '-'
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ))}

      {pastContracts.length > 0 && (
        <div className="mb-8">
          <div className="mb-3 flex items-center justify-between gap-3">
            <h2 className="text-lg font-semibold text-on-surface-strong flex items-center gap-2">
              <History size={18} className="text-on-surface-faint" />
              Historial de Contratos ({pastContracts.length})
            </h2>
            <button
              type="button"
              onClick={() => setContractHistoryOpen((prev) => !prev)}
              className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-surface-raised text-on-surface-medium hover:text-on-surface-strong transition-all duration-150"
            >
              {contractHistoryOpen ? 'Ocultar historial' : 'Ver historial'}
            </button>
          </div>
          {contractHistoryOpen && (
            <div className={tableContainerCls}>
              <table className="w-full text-sm">
                <thead>
                  <tr className={tableHeaderCls}>
                    <th className={tableHeaderCellCls}>Inquilino</th>
                    <th className={tableHeaderCellCls}>Periodo</th>
                    <th className={tableHeaderCellCls}>Renta</th>
                    <th className={tableHeaderCellCls}>Condición de entrega</th>
                  </tr>
                </thead>
                <tbody>
                  {pastContracts.map((c) => {
                    const term = terminationsByContract[c.id];
                    return (
                      <tr key={c.id} className={tableRowCls}>
                        <td className={tableCellCls}>
                          {c.tenant ? (
                            <Link
                              to={`/tenants/${c.tenant.id}`}
                              className="font-medium text-on-surface hover:text-primary-600 transition-colors"
                            >
                              {c.tenant.name}
                            </Link>
                          ) : (
                            '-'
                          )}
                        </td>
                        <td className={`${tableCellCls} text-on-surface-medium`}>
                          {formatDate(c.startDate)} —{' '}
                          {formatDate(term?.actualDepartureDate ?? c.endDate)}
                        </td>
                        <td
                          className={`${tableCellCls} font-medium text-on-surface`}
                        >
                          S/ {Number(c.rentAmount).toFixed(2)}
                        </td>
                        <td className={`${tableCellCls} text-on-surface-muted`}>
                          {term?.apartmentCondition || 'Sin observaciones'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      <Modal
        isOpen={readingModalOpen}
        onClose={() => setReadingModalOpen(false)}
        title="Registrar Lecturas"
      >
        <form onSubmit={submitReadings} className="space-y-4">
          <div>
            <label className="block text-[13px] font-medium text-on-surface-medium mb-1.5">
              <Calendar size={12} className="inline mr-1" />
              Fecha
            </label>
            <DatePicker
              value={readingDate}
              onChange={setReadingDate}
              required
            />
          </div>

          {lightMeter && (
            <div>
              <label className="block text-[13px] font-medium text-on-surface-medium mb-1.5 flex items-center gap-1.5">
                <Zap size={13} className="text-amber-500" /> Luz
                {lightLastReading !== null && (
                  <span className="font-normal text-on-surface-muted">
                    — anterior: {lightLastReading}
                  </span>
                )}
              </label>
              <input
                type="number"
                step="any"
                value={lightValue}
                onChange={(e) => setLightValue(e.target.value)}
                placeholder="Nueva lectura"
                className={inputCls}
              />
              {lightError && (
                <p className="text-xs text-red-600 dark:text-red-400 mt-1">
                  {lightError}
                </p>
              )}
            </div>
          )}

          {waterMeter && (
            <div>
              <label className="block text-[13px] font-medium text-on-surface-medium mb-1.5 flex items-center gap-1.5">
                <Droplets size={13} className="text-blue-500" /> Agua
                {waterLastReading !== null && (
                  <span className="font-normal text-on-surface-muted">
                    — anterior: {waterLastReading}
                  </span>
                )}
              </label>
              <input
                type="number"
                step="any"
                value={waterValue}
                onChange={(e) => setWaterValue(e.target.value)}
                placeholder="Nueva lectura"
                className={inputCls}
              />
              {waterError && (
                <p className="text-xs text-red-600 dark:text-red-400 mt-1">
                  {waterError}
                </p>
              )}
            </div>
          )}

          <button
            type="submit"
            disabled={
              submitting ||
              !!lightError ||
              !!waterError ||
              (!lightValue && !waterValue)
            }
            className={btnCls}
          >
            {submitting ? 'Guardando...' : 'Registrar Lecturas'}
          </button>
        </form>
      </Modal>

      <Modal
        isOpen={!!addMissing}
        onClose={() => setAddMissing(null)}
        title={
          addMissing?.type === 'light'
            ? 'Agregar Lectura de Luz'
            : 'Agregar Lectura de Agua'
        }
      >
        <form onSubmit={handleAddMissingSubmit} className="space-y-4">
          <div className="flex items-center gap-2 text-[13px] text-on-surface-muted">
            {addMissing?.type === 'light' ? (
              <>
                <Zap size={13} className="text-amber-500" /> Lectura anterior:{' '}
                {lightLastReading ?? 'N/A'}
              </>
            ) : (
              <>
                <Droplets size={13} className="text-blue-500" /> Lectura
                anterior: {waterLastReading ?? 'N/A'}
              </>
            )}
          </div>
          <div>
            <label className="block text-[13px] font-medium text-on-surface-medium mb-1.5">
              Valor
            </label>
            <input
              type="number"
              step="any"
              value={addMissingValue}
              onChange={(e) => setAddMissingValue(e.target.value)}
              placeholder="Nueva lectura"
              required
              className={inputCls}
            />
          </div>
          <div>
            <label className="block text-[13px] font-medium text-on-surface-medium mb-1.5">
              <Calendar size={12} className="inline mr-1" />
              Fecha
            </label>
            <DatePicker
              value={addMissingDate}
              onChange={setAddMissingDate}
              required
            />
          </div>
          <button
            type="submit"
            disabled={addMissingSubmitting || !addMissingValue}
            className={btnCls}
          >
            {addMissingSubmitting ? 'Guardando...' : 'Guardar Lectura'}
          </button>
        </form>
      </Modal>

      <Modal
        isOpen={!!editingId}
        onClose={() => setEditingId(null)}
        title="Editar Lectura"
      >
        <form onSubmit={handleEditSubmit} className="space-y-4">
          <div>
            <label className="block text-[13px] font-medium text-on-surface-medium mb-1.5">
              Valor
            </label>
            <input
              type="number"
              step="any"
              value={editValue}
              onChange={(e) => setEditValue(e.target.value)}
              required
              className={inputCls}
            />
          </div>
          <div>
            <label className="block text-[13px] font-medium text-on-surface-medium mb-1.5">
              <Calendar size={12} className="inline mr-1" />
              Fecha
            </label>
            <DatePicker value={editDate} onChange={setEditDate} required />
          </div>
          <button type="submit" disabled={editSubmitting} className={btnCls}>
            {editSubmitting ? 'Guardando...' : 'Guardar cambios'}
          </button>
        </form>
      </Modal>

      <Modal
        isOpen={editDeptOpen}
        onClose={() => setEditDeptOpen(false)}
        title="Editar Departamento"
      >
        <form onSubmit={handleEditDepartmentSubmit} className="space-y-4">
          <div>
            <label className="block text-[13px] font-medium text-on-surface-medium mb-1.5">
              Nombre
            </label>
            <input
              type="text"
              value={deptName}
              onChange={(e) => setDeptName(e.target.value)}
              required
              className={inputCls}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[13px] font-medium text-on-surface-medium mb-1.5">
                Piso
              </label>
              <input
                type="number"
                step="1"
                value={deptFloor}
                onChange={(e) => setDeptFloor(e.target.value)}
                required
                className={inputCls}
              />
            </div>
            <div>
              <label className="block text-[13px] font-medium text-on-surface-medium mb-1.5">
                Habitaciones
              </label>
              <input
                type="number"
                step="1"
                min="1"
                value={deptRooms}
                onChange={(e) => setDeptRooms(e.target.value)}
                required
                className={inputCls}
              />
            </div>
          </div>
          {properties.length > 0 && (
            <div>
              <label className="block text-[13px] font-medium text-on-surface-medium mb-1.5">
                Propiedad
              </label>
              <select
                value={deptPropertyId}
                onChange={(e) => setDeptPropertyId(e.target.value)}
                required
                className={inputCls}
              >
                {properties.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
          )}
          <button
            type="submit"
            disabled={editDeptSubmitting}
            className={btnCls}
          >
            {editDeptSubmitting ? 'Guardando...' : 'Guardar cambios'}
          </button>
        </form>
      </Modal>

      <Modal
        isOpen={deleteDeptOpen}
        onClose={() => setDeleteDeptOpen(false)}
        title="Eliminar Departamento"
      >
        <div className="space-y-4">
          <p className="text-sm text-on-surface-medium">
            ¿Seguro que deseas eliminar{' '}
            <strong className="text-on-surface">{department.name}</strong>? Se
            eliminarán también sus medidores y lecturas asociadas. Esta acción
            no se puede deshacer.
          </p>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setDeleteDeptOpen(false)}
              className="px-4 py-2 text-sm font-medium rounded-xl bg-surface-raised text-on-surface-medium hover:text-on-surface transition-colors"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={deleteDeptSubmitting}
              onClick={() => void handleDeleteDepartment()}
              className="px-4 py-2 text-sm font-medium rounded-xl bg-red-600 hover:bg-red-700 text-white disabled:opacity-50 transition-colors"
            >
              {deleteDeptSubmitting ? 'Eliminando...' : 'Eliminar'}
            </button>
          </div>
        </div>
      </Modal>

      <Modal
        isOpen={assignModalOpen}
        onClose={() => setAssignModalOpen(false)}
        title={`Asignar Inquilino — ${department.name}`}
      >
        <form onSubmit={handleAssignContract} className="space-y-4">
          <div>
            <label className="block text-[13px] font-medium text-on-surface-medium mb-1.5">
              Inquilino
            </label>
            <select
              value={selectedTenantId}
              onChange={(e) => setSelectedTenantId(e.target.value)}
              required
              className={inputCls}
            >
              <option value="">Seleccionar inquilino...</option>
              {allTenants.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name} ({t.documentId})
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[13px] font-medium text-on-surface-medium mb-1.5">
                Fecha Inicio
              </label>
              <DatePicker
                value={contractStart}
                onChange={setContractStart}
                required
              />
            </div>
            <div>
              <label className="block text-[13px] font-medium text-on-surface-medium mb-1.5">
                Fecha Fin
              </label>
              <DatePicker
                value={contractEnd}
                onChange={setContractEnd}
                required
              />
            </div>
          </div>
          <div>
            <label className="block text-[13px] font-medium text-on-surface-medium mb-1.5">
              Renta Mensual
            </label>
            <input
              type="number"
              step="0.01"
              min="0"
              value={contractRent}
              onChange={(e) => setContractRent(e.target.value)}
              placeholder="1500.00"
              required
              className={inputCls}
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[13px] font-medium text-on-surface-medium mb-1.5">
                Adelanto
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={contractAdvance}
                onChange={(e) => setContractAdvance(e.target.value)}
                placeholder="0.00"
                className={inputCls}
              />
            </div>
            <div>
              <label className="block text-[13px] font-medium text-on-surface-medium mb-1.5">
                Garantía
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={contractGuarantee}
                onChange={(e) => setContractGuarantee(e.target.value)}
                placeholder="0.00"
                className={inputCls}
              />
            </div>
          </div>
          <button
            type="submit"
            disabled={assignSubmitting}
            className={btnCls}
          >
            {assignSubmitting ? 'Guardando...' : 'Crear Contrato'}
          </button>
        </form>
      </Modal>
    </div>
  );
}
