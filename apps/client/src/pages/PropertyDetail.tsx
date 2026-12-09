import { useState, useEffect, useMemo } from 'react';
import { useParams, Link } from 'react-router-dom';
import {
  ArrowLeft,
  Building2,
  MapPin,
  DoorOpen,
  Users,
  Gauge,
  CreditCard,
  Plus,
  Layers,
  BedDouble,
  Mail,
  Phone,
  DollarSign,
  Droplets,
  Zap,
  Pencil,
  History,
} from 'lucide-react';
import { apiFetch, apiPost, apiPatch } from '../lib/api';
import { PageSkeleton } from '../components/Skeleton';
import EmptyState from '../components/EmptyState';
import Modal from '../components/Modal';
import SealCard from '../components/seal/SealCard';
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
  address: string;
  lightCostPerUnit: number;
  waterCostPerUnit: number;
  sealSupplyCode: string | null;
  sealBranchCode: string | null;
  sealLastSyncedAt: string | null;
  sealLastSyncError: string | null;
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

interface Department {
  id: string;
  name: string;
  floor: number;
  numberOfRooms: number;
  property?: Property;
  isAvailable: boolean;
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
  advancePayment: number;
  guaranteeDeposit: number;
  status: 'active' | 'terminated';
  tenant: Tenant;
  department: Department;
}

interface DepartmentMeter {
  id: string;
  meterType: 'light' | 'water';
  department: Department;
}

interface Payment {
  id: string;
  amount: number;
  date: string;
  description?: string;
  contract: Contract;
}

type Tab = 'departments' | 'tenants' | 'meters' | 'payments';

export default function PropertyDetail() {
  const { id } = useParams<{ id: string }>();
  const propertyId = id!;

  const [property, setProperty] = useState<Property | null>(null);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [allContracts, setAllContracts] = useState<Contract[]>([]);
  const [allDeptMeters, setAllDeptMeters] = useState<DepartmentMeter[]>([]);
  const [allPayments, setAllPayments] = useState<Payment[]>([]);

  const [consumptionMap, setConsumptionMap] = useState<
    Record<string, ConsumptionData>
  >({});

  const [loading, setLoading] = useState(true);

  const [tab, setTab] = useState<Tab>('departments');
  const [showTenantHistory, setShowTenantHistory] = useState(false);

  const [modalOpen, setModalOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const [editModalOpen, setEditModalOpen] = useState(false);
  const [editName, setEditName] = useState('');
  const [editAddress, setEditAddress] = useState('');
  const [editLightCost, setEditLightCost] = useState('');
  const [editWaterCost, setEditWaterCost] = useState('');

  const [deptName, setDeptName] = useState('');
  const [deptFloor, setDeptFloor] = useState('');
  const [deptRooms, setDeptRooms] = useState('');
  const [deptWaterReading, setDeptWaterReading] = useState('');
  const [deptLightReading, setDeptLightReading] = useState('');
  const [deptWaterReadingDate, setDeptWaterReadingDate] = useState(() =>
    new Date().toISOString().slice(0, 10),
  );
  const [deptLightReadingDate, setDeptLightReadingDate] = useState(() =>
    new Date().toISOString().slice(0, 10),
  );
  const [deptInitialBillingMonth, setDeptInitialBillingMonth] = useState(
    () => new Date().getMonth() + 1,
  );
  const [deptInitialBillingYear, setDeptInitialBillingYear] = useState(() =>
    new Date().getFullYear(),
  );

  const [tenantName, setTenantName] = useState('');
  const [tenantEmail, setTenantEmail] = useState('');
  const [tenantPhone, setTenantPhone] = useState('');
  const [tenantDocumentId, setTenantDocumentId] = useState('');

  const [contractDeptId, setContractDeptId] = useState('');
  const [contractStart, setContractStart] = useState('');
  const [contractEnd, setContractEnd] = useState('');
  const [contractRent, setContractRent] = useState('');
  const [contractAdvance, setContractAdvance] = useState('');
  const [contractGuarantee, setContractGuarantee] = useState('');

  const [meterType, setMeterType] = useState<'light' | 'water'>('light');
  const [meterEntityId, setMeterEntityId] = useState('');

  const [payAmount, setPayAmount] = useState('');
  const [payDate, setPayDate] = useState('');
  const [payDesc, setPayDesc] = useState('');
  const [payContractId, setPayContractId] = useState('');

  const [readingModalOpen, setReadingModalOpen] = useState(false);
  const [readingMeterId, setReadingMeterId] = useState<string | null>(null);
  const [readingValue, setReadingValue] = useState('');
  const [readingDate, setReadingDate] = useState('');

  const departmentIds = useMemo(
    () => new Set(departments.map((d) => d.id)),
    [departments],
  );

  const contracts = useMemo(
    () => allContracts.filter((c) => departmentIds.has(c.department?.id)),
    [allContracts, departmentIds],
  );

  const contractIds = useMemo(
    () => new Set(contracts.map((c) => c.id)),
    [contracts],
  );

  const deptMeters = useMemo(
    () => allDeptMeters.filter((m) => departmentIds.has(m.department?.id)),
    [allDeptMeters, departmentIds],
  );

  const payments = useMemo(
    () => allPayments.filter((p) => contractIds.has(p.contract?.id)),
    [allPayments, contractIds],
  );

  const today = new Date().toISOString().slice(0, 10);

  const isVisibleTenantContract = (contract: Contract) =>
    contract.status === 'active' && Boolean(contract.tenant);

  const visibleTenantContracts = useMemo(
    () =>
      contracts
        .filter(isVisibleTenantContract)
        .sort(
          (a, b) =>
            (a.department?.name || '').localeCompare(
              b.department?.name || '',
            ) || a.startDate.localeCompare(b.startDate),
        ),
    [contracts],
  );

  const historicalTenantContracts = useMemo(
    () =>
      contracts
        .filter((c) => c.tenant && !isVisibleTenantContract(c))
        .sort((a, b) => b.endDate.localeCompare(a.endDate)),
    [contracts],
  );

  const totalPayments = useMemo(
    () => payments.reduce((s, p) => s + p.amount, 0),
    [payments],
  );

  useEffect(() => {
    Promise.all([
      apiFetch<Property>(`/properties/${propertyId}`),
      apiFetch<Department[]>(`/properties/${propertyId}/departments`),
      apiFetch<Contract[]>('/contracts'),
      apiFetch<DepartmentMeter[]>('/department-meters'),
      apiFetch<Payment[]>('/payments'),
    ])
      .then(([prop, depts, con, dm, pay]) => {
        setProperty(prop);
        setDepartments(depts);
        setAllContracts(con);
        setAllDeptMeters(dm);
        setAllPayments(pay);
      })
      .catch(() => showError('No se pudieron cargar los datos de la propiedad'))
      .finally(() => setLoading(false));
  }, [propertyId]);

  useEffect(() => {
    if (departments.length === 0) return;
    departments.forEach((dept) => {
      apiFetch<ConsumptionData>(`/departments/${dept.id}/consumption`)
        .then((data) => {
          setConsumptionMap((prev) => ({ ...prev, [dept.id]: data }));
        })
        .catch(() => {
          /* ignore consumption fetch errors */
        });
    });
  }, [departments]);

  const todayStr = () => new Date().toISOString().slice(0, 10);

  const refreshConsumption = () => {
    departments.forEach((dept) => {
      apiFetch<ConsumptionData>(`/departments/${dept.id}/consumption`)
        .then((data) => {
          setConsumptionMap((prev) => ({ ...prev, [dept.id]: data }));
        })
        .catch(() => {
          /* ignore */
        });
    });
  };

  const resetForm = () => {
    setDeptName('');
    setDeptFloor('');
    setDeptRooms('');
    setDeptWaterReading('');
    setDeptLightReading('');
    setDeptWaterReadingDate(todayStr());
    setDeptLightReadingDate(todayStr());
    setDeptInitialBillingMonth(new Date().getMonth() + 1);
    setDeptInitialBillingYear(new Date().getFullYear());
    setTenantName('');
    setTenantEmail('');
    setTenantPhone('');
    setTenantDocumentId('');
    setContractDeptId('');
    setContractStart('');
    setContractEnd('');
    setContractRent('');
    setContractAdvance('');
    setContractGuarantee('');
    setMeterType('light');
    setMeterEntityId('');
    setPayAmount('');
    setPayDate('');
    setPayDesc('');
    setPayContractId('');
  };

  const openModal = () => {
    resetForm();
    setModalOpen(true);
  };

  const openEditModal = () => {
    if (!property) return;
    setEditName(property.name);
    setEditAddress(property.address);
    setEditLightCost(String(property.lightCostPerUnit));
    setEditWaterCost(String(property.waterCostPerUnit));
    setEditModalOpen(true);
  };

  const submitEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!property || !editName || !editAddress) return;
    setSubmitting(true);
    try {
      const updated = await apiPatch<Property>(`/properties/${property.id}`, {
        name: editName,
        address: editAddress,
        lightCostPerUnit: Number(editLightCost),
        waterCostPerUnit: Number(editWaterCost),
      });
      setProperty(updated);
      setEditModalOpen(false);
      showSuccess('Propiedad actualizada exitosamente');
    } catch {
      showError('Error al actualizar la propiedad');
    } finally {
      setSubmitting(false);
    }
  };

  const submitDepartment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (
      !deptName ||
      !deptFloor ||
      !deptRooms ||
      deptWaterReading === '' ||
      deptLightReading === '' ||
      !deptWaterReadingDate ||
      !deptLightReadingDate
    ) {
      return;
    }
    setSubmitting(true);
    try {
      const body = {
        name: deptName.trim(),
        floor: Number(deptFloor),
        numberOfRooms: Number(deptRooms),
        propertyId,
        initialWaterReading: Number(deptWaterReading),
        initialWaterReadingDate: deptWaterReadingDate,
        initialElectricityReading: Number(deptLightReading),
        initialElectricityReadingDate: deptLightReadingDate,
        initialBillingMonth: deptInitialBillingMonth,
        initialBillingYear: deptInitialBillingYear,
      };

      const added = await apiPost<Department>('/departments', body);
      setDepartments((prev) => [...prev, added]);
      const refreshedMeters =
        await apiFetch<DepartmentMeter[]>('/department-meters');
      setAllDeptMeters(refreshedMeters);
      setModalOpen(false);
      showSuccess('Departamento agregado exitosamente');
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg.includes('already exists')) {
        showError('Ya existe un departamento con ese nombre en esta propiedad');
      } else {
        showError('Error al agregar departamento');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const submitTenantAndContract = async (e: React.FormEvent) => {
    e.preventDefault();
    if (
      !tenantName ||
      !tenantPhone ||
      !tenantDocumentId ||
      !contractDeptId ||
      !contractStart ||
      !contractEnd ||
      !contractRent
    ) {
      return;
    }
    setSubmitting(true);
    try {
      const tenantBody: Record<string, string> = {
        name: tenantName,
        phone: tenantPhone,
        documentId: tenantDocumentId,
      };
      if (tenantEmail) tenantBody.email = tenantEmail;
      const newTenant = await apiPost<Tenant>('/tenants', tenantBody);

      await apiPost('/contracts', {
        startDate: contractStart,
        endDate: contractEnd,
        rentAmount: Number(contractRent),
        advancePayment: Number(contractAdvance) || 0,
        guaranteeDeposit: Number(contractGuarantee) || 0,
        tenantId: newTenant.id,
        departmentId: contractDeptId,
      });

      const [contractsData, deptsData] = await Promise.all([
        apiFetch<Contract[]>('/contracts'),
        apiFetch<Department[]>(`/properties/${propertyId}/departments`),
      ]);
      setAllContracts(contractsData);
      setDepartments(deptsData);
      setModalOpen(false);
      showSuccess('Inquilino agregado exitosamente');
    } catch {
      showError(
        'Error al agregar inquilino. Verifique que el documento de identidad no este ya registrado.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  const submitMeter = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!meterEntityId) return;
    setSubmitting(true);
    try {
      const added = await apiPost<DepartmentMeter>('/department-meters', {
        meterType,
        departmentId: meterEntityId,
      });
      setAllDeptMeters((prev) => [...prev, added]);
      setModalOpen(false);
      setReadingMeterId(added.id);
      setReadingValue('');
      setReadingDate(todayStr());
      setReadingModalOpen(true);
      showSuccess('Medidor de departamento agregado exitosamente');
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg.includes('already has')) {
        showError('Este departamento ya tiene un medidor de ese tipo');
      } else {
        showError('Error al agregar medidor');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const submitPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payAmount || !payDate || !payContractId) return;
    setSubmitting(true);
    try {
      const body: Record<string, unknown> = {
        amount: Number(payAmount),
        date: payDate,
        contractId: payContractId,
      };
      if (payDesc) body.description = payDesc;
      const added = await apiPost<Payment>('/payments', body);
      setAllPayments((prev) => [...prev, added]);
      setModalOpen(false);
      showSuccess('Pago registrado exitosamente');
    } catch {
      showError('Error al registrar pago');
    } finally {
      setSubmitting(false);
    }
  };

  const submitReading = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!readingValue || !readingDate || !readingMeterId) return;
    setSubmitting(true);
    try {
      await apiPost('/meter-readings', {
        reading: Number(readingValue),
        date: readingDate,
        departmentMeterId: readingMeterId,
      });
      setReadingModalOpen(false);
      refreshConsumption();
      showSuccess('Lectura registrada exitosamente');
    } catch {
      showError('Error al registrar lectura');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) return <PageSkeleton />;

  if (!property) {
    return (
      <div className="animate-fade-in">
        <EmptyState
          icon={Building2}
          title="Propiedad no encontrada"
          description="La propiedad solicitada no existe."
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

  const tabs: { key: Tab; label: string; count: number }[] = [
    { key: 'departments', label: 'Departamentos', count: departments.length },
    {
      key: 'tenants',
      label: 'Inquilinos',
      count: visibleTenantContracts.length,
    },
    {
      key: 'meters',
      label: 'Medidores',
      count: deptMeters.length,
    },
    { key: 'payments', label: 'Pagos', count: payments.length },
  ];

  const statCards: {
    label: string;
    value: number;
    icon: typeof Building2;
    containerCls: string;
    iconCls: string;
  }[] = [
    {
      label: 'Departamentos',
      value: departments.length,
      icon: DoorOpen,
      containerCls:
        'bg-violet-50 dark:bg-violet-950/40 ring-1 ring-violet-100 dark:ring-violet-800/40',
      iconCls: 'text-violet-600 dark:text-violet-400',
    },
    {
      label: 'Inquilinos',
      value: visibleTenantContracts.length,
      icon: Users,
      containerCls:
        'bg-emerald-50 dark:bg-emerald-950/40 ring-1 ring-emerald-100 dark:ring-emerald-800/40',
      iconCls: 'text-emerald-600 dark:text-emerald-400',
    },
    {
      label: 'Medidores',
      value: deptMeters.length,
      icon: Gauge,
      containerCls:
        'bg-cyan-50 dark:bg-cyan-950/40 ring-1 ring-cyan-100 dark:ring-cyan-800/40',
      iconCls: 'text-cyan-600 dark:text-cyan-400',
    },
    {
      label: 'Pagos',
      value: payments.length,
      icon: CreditCard,
      containerCls:
        'bg-blue-50 dark:bg-blue-950/40 ring-1 ring-blue-100 dark:ring-blue-800/40',
      iconCls: 'text-blue-600 dark:text-blue-400',
    },
  ];

  const modalTitle: Record<Tab, string> = {
    departments: 'Nuevo Departamento',
    tenants: 'Nuevo Inquilino',
    meters: 'Nuevo Medidor',
    payments: 'Nuevo Pago',
  };

  const submitHandler: Record<Tab, (e: React.FormEvent) => Promise<void>> = {
    departments: submitDepartment,
    tenants: submitTenantAndContract,
    meters: submitMeter,
    payments: submitPayment,
  };

  return (
    <div className="animate-fade-in">
      <div className="flex items-center gap-4 mb-6">
        <Link
          to="/properties"
          className="w-10 h-10 rounded-xl bg-surface-raised flex items-center justify-center text-on-surface-medium hover:bg-surface-raised hover:text-on-surface-strong transition-all duration-150 flex-shrink-0"
        >
          <ArrowLeft size={19} />
        </Link>
        <div className="min-w-0 flex-1">
          <h1 className="text-2xl font-bold text-on-surface truncate tracking-tight">
            {property.name}
          </h1>
          <div className="flex items-center gap-1.5 text-[13px] text-on-surface-muted mt-0.5">
            <MapPin size={13} />
            <span className="truncate">{property.address}</span>
          </div>
          <div className="flex items-center gap-3 text-[12px] text-on-surface-muted mt-1">
            <span className="inline-flex items-center gap-1">
              <Zap size={12} className="text-amber-500" />
              S/ {Number(property.lightCostPerUnit).toFixed(2)} / kWh
            </span>
            <span className="inline-flex items-center gap-1">
              <Droplets size={12} className="text-blue-500" />
              S/ {Number(property.waterCostPerUnit).toFixed(2)} / m³
            </span>
          </div>
        </div>
        <button
          onClick={openEditModal}
          className="inline-flex items-center gap-2 px-3 py-2 bg-surface-raised hover:bg-surface-alt text-on-surface-medium hover:text-on-surface text-sm font-medium rounded-xl transition-all duration-150 flex-shrink-0"
          title="Editar propiedad"
        >
          <Pencil size={15} />
          <span className="hidden sm:inline">Editar</span>
        </button>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 mb-6">
        {statCards.map((s) => (
          <div
            key={s.label}
            className="bg-surface rounded-2xl border border-border p-4 flex items-center gap-3"
          >
            <div
              className={`w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0 ${s.containerCls}`}
            >
              <s.icon size={19} className={s.iconCls} />
            </div>
            <div className="min-w-0">
              <p className="text-xl font-bold text-on-surface">{s.value}</p>
              <p className="text-[11px] text-on-surface-muted truncate uppercase tracking-wider font-medium">
                {s.label}
              </p>
            </div>
          </div>
        ))}
      </div>

      <div className="flex gap-1 bg-surface-raised/80 p-1 rounded-xl w-fit mb-6 overflow-x-auto">
        {tabs.map((t) => (
          <button
            key={t.key}
            onClick={() => setTab(t.key)}
            className={`px-4 py-2 rounded-lg text-sm font-medium transition-all duration-150 whitespace-nowrap ${
              tab === t.key
                ? 'bg-surface text-on-surface shadow-sm ring-1 ring-black/[0.04] dark:ring-white/[0.08]'
                : 'text-on-surface-muted hover:text-on-surface-medium'
            }`}
          >
            {t.label} ({t.count})
          </button>
        ))}
      </div>

      <div className="flex justify-end mb-4">
        <button
          onClick={openModal}
          disabled={
            tab === 'tenants' && !departments.some((d) => d.isAvailable)
          }
          className="inline-flex items-center gap-2 px-4 py-2.5 bg-primary-600 hover:bg-primary-700 active:bg-primary-800 disabled:bg-surface-raised disabled:text-on-surface-faint disabled:cursor-not-allowed text-white text-sm font-medium rounded-xl shadow-sm shadow-primary-600/20 transition-all duration-150"
          title={
            tab === 'tenants' && !departments.some((d) => d.isAvailable)
              ? 'No hay departamentos disponibles'
              : ''
          }
        >
          <Plus size={16} />
          Agregar
        </button>
      </div>

      {tab === 'departments' &&
        (departments.length === 0 ? (
          <EmptyState
            icon={DoorOpen}
            title="Sin departamentos"
            description="Agrega departamentos a esta propiedad."
          />
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {departments.map((d) => {
              const cons = consumptionMap[d.id];
              return (
                <Link
                  key={d.id}
                  to={`/departments/${d.id}`}
                  className="block bg-surface rounded-2xl border border-border p-5 hover:shadow-lg hover:shadow-shadow hover:-translate-y-0.5 hover:border-primary-200/60 dark:hover:border-primary-800/40 transition-all duration-200 cursor-pointer"
                >
                  <div className="flex items-start gap-3 mb-3">
                    <div className="w-10 h-10 rounded-xl bg-violet-50 dark:bg-violet-950/40 flex items-center justify-center flex-shrink-0 ring-1 ring-violet-100 dark:ring-violet-800/40">
                      <DoorOpen
                        size={19}
                        className="text-violet-600 dark:text-violet-400"
                      />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3 className="font-semibold text-on-surface truncate">
                          {d.name}
                        </h3>
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold flex-shrink-0 ${d.isAvailable ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 ring-1 ring-emerald-200/50 dark:ring-emerald-700/40' : 'bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 ring-1 ring-red-200/50 dark:ring-red-700/40'}`}
                        >
                          {d.isAvailable ? 'Disponible' : 'Ocupado'}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex gap-4 pt-3 border-t border-border-light">
                    <div className="flex items-center gap-1.5 text-[13px] text-on-surface-medium">
                      <Layers size={13} className="text-on-surface-faint" />
                      Piso {d.floor}
                    </div>
                    <div className="flex items-center gap-1.5 text-[13px] text-on-surface-medium">
                      <BedDouble size={13} className="text-on-surface-faint" />
                      {d.numberOfRooms} hab.
                    </div>
                  </div>

                  {cons && (
                    <div className="mt-3 pt-3 border-t border-border-light grid grid-cols-2 gap-3">
                      <div className="flex items-start gap-2">
                        <Zap size={13} className="text-amber-500 mt-0.5" />
                        <div className="text-xs text-on-surface-medium">
                          {cons.light.prevReading !== null ? (
                            <>
                              <span className="font-medium text-on-surface">
                                {cons.light.consumption} u
                              </span>
                              <span className="block text-emerald-600 dark:text-emerald-400 font-medium">
                                S/ {cons.light.cost.toFixed(2)}
                              </span>
                            </>
                          ) : (
                            <span className="text-on-surface-faint">
                              Sin lecturas
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="flex items-start gap-2">
                        <Droplets size={13} className="text-blue-500 mt-0.5" />
                        <div className="text-xs text-on-surface-medium">
                          {cons.water.prevReading !== null ? (
                            <>
                              <span className="font-medium text-on-surface">
                                {cons.water.consumption} u
                              </span>
                              <span className="block text-emerald-600 dark:text-emerald-400 font-medium">
                                S/ {cons.water.cost.toFixed(2)}
                              </span>
                            </>
                          ) : (
                            <span className="text-on-surface-faint">
                              Sin lecturas
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  )}
                </Link>
              );
            })}
          </div>
        ))}

      {tab === 'tenants' && (
        <div className="space-y-4">
          {visibleTenantContracts.length === 0 ? (
            <EmptyState
              icon={Users}
              title="Sin inquilinos vigentes"
              description="No hay inquilinos con contratos vigentes en esta propiedad."
            />
          ) : (
            <div className={tableContainerCls}>
              <table className="w-full text-sm">
                <thead>
                  <tr className={tableHeaderCls}>
                    <th className={tableHeaderCellCls}>Nombre</th>
                    <th
                      className={`${tableHeaderCellCls} hidden md:table-cell`}
                    >
                      Departamento
                    </th>
                    <th className={tableHeaderCellCls}>Email</th>
                    <th
                      className={`${tableHeaderCellCls} hidden sm:table-cell`}
                    >
                      Telefono
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {visibleTenantContracts.map((contract) => (
                    <tr key={contract.id} className={tableRowCls}>
                      <td className={tableCellCls}>
                        <div className="flex items-center gap-3">
                          <div className="w-8 h-8 rounded-full bg-gradient-to-br from-emerald-100 dark:from-emerald-900/40 to-emerald-50 dark:to-emerald-950/30 flex items-center justify-center text-emerald-700 dark:text-emerald-300 font-semibold text-xs ring-1 ring-emerald-200/50 dark:ring-emerald-700/40">
                            {contract.tenant.name.charAt(0).toUpperCase()}
                          </div>
                          <Link
                            to={`/tenants/${contract.tenant.id}`}
                            className="font-medium text-on-surface hover:text-primary-600 transition-colors"
                          >
                            {contract.tenant.name}
                          </Link>
                          {contract.endDate.slice(0, 10) < today && (
                            <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-100 dark:bg-amber-900/40 text-amber-700 dark:text-amber-300 ring-1 ring-amber-200/50 dark:ring-amber-700/40">
                              Vencido
                            </span>
                          )}
                        </div>
                      </td>
                      <td className={`${tableCellCls} hidden md:table-cell`}>
                        <div className="flex items-center gap-1.5 text-on-surface-medium">
                          <DoorOpen
                            size={14}
                            className="text-on-surface-faint"
                          />
                          {contract.department?.name || '-'}
                        </div>
                      </td>
                      <td className={tableCellCls}>
                        {contract.tenant.email ? (
                          <div className="flex items-center gap-1.5 text-on-surface-medium">
                            <Mail size={14} className="text-on-surface-faint" />
                            {contract.tenant.email}
                          </div>
                        ) : (
                          <span className="text-on-surface-ghost">-</span>
                        )}
                      </td>
                      <td className={`${tableCellCls} hidden sm:table-cell`}>
                        <div className="flex items-center gap-1.5 text-on-surface-medium">
                          <Phone size={14} className="text-on-surface-faint" />
                          {contract.tenant.phone}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {historicalTenantContracts.length > 0 && (
            <div>
              <button
                type="button"
                onClick={() => setShowTenantHistory((value) => !value)}
                className="inline-flex items-center gap-2 rounded-xl border border-border bg-surface px-4 py-2 text-sm font-medium text-on-surface-medium transition-all duration-150 hover:bg-surface-alt hover:text-on-surface"
              >
                <History size={15} />
                {showTenantHistory ? 'Ocultar historial' : 'Ver historial'} (
                {historicalTenantContracts.length})
              </button>

              {showTenantHistory && (
                <div className={`${tableContainerCls} mt-3`}>
                  <table className="w-full text-sm">
                    <thead>
                      <tr className={tableHeaderCls}>
                        <th className={tableHeaderCellCls}>Nombre</th>
                        <th
                          className={`${tableHeaderCellCls} hidden md:table-cell`}
                        >
                          Departamento
                        </th>
                        <th className={tableHeaderCellCls}>Periodo</th>
                        <th
                          className={`${tableHeaderCellCls} hidden sm:table-cell`}
                        >
                          Telefono
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {historicalTenantContracts.map((contract) => (
                        <tr key={contract.id} className={tableRowCls}>
                          <td className={tableCellCls}>
                            <div className="flex items-center gap-3">
                              <div className="w-8 h-8 rounded-full bg-surface-raised flex items-center justify-center text-on-surface-medium font-semibold text-xs ring-1 ring-border-ring">
                                {contract.tenant.name.charAt(0).toUpperCase()}
                              </div>
                              <Link
                                to={`/tenants/${contract.tenant.id}`}
                                className="font-medium text-on-surface hover:text-primary-600 transition-colors"
                              >
                                {contract.tenant.name}
                              </Link>
                            </div>
                          </td>
                          <td
                            className={`${tableCellCls} hidden md:table-cell`}
                          >
                            <div className="flex items-center gap-1.5 text-on-surface-medium">
                              <DoorOpen
                                size={14}
                                className="text-on-surface-faint"
                              />
                              {contract.department?.name || '-'}
                            </div>
                          </td>
                          <td className={tableCellCls}>
                            <span className="text-on-surface-medium">
                              {contract.startDate.slice(0, 10)} -{' '}
                              {contract.endDate.slice(0, 10)}
                            </span>
                          </td>
                          <td
                            className={`${tableCellCls} hidden sm:table-cell`}
                          >
                            <div className="flex items-center gap-1.5 text-on-surface-medium">
                              <Phone
                                size={14}
                                className="text-on-surface-faint"
                              />
                              {contract.tenant.phone}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {tab === 'meters' && (
        <>
          {deptMeters.length === 0 ? (
            <EmptyState
              icon={Gauge}
              title="Sin medidores"
              description="No hay medidores de departamento registrados."
            />
          ) : (
            <div className={tableContainerCls}>
              <table className="w-full text-sm">
                <thead>
                  <tr className={tableHeaderCls}>
                    <th className={tableHeaderCellCls}>ID</th>
                    <th className={tableHeaderCellCls}>Tipo</th>
                    <th className={tableHeaderCellCls}>Departamento</th>
                    <th className={tableHeaderCellCls}>Acciones</th>
                  </tr>
                </thead>
                <tbody>
                  {deptMeters.map((m) => (
                    <tr key={m.id} className={tableRowCls}>
                      <td
                        className={`${tableCellCls} font-mono text-on-surface-muted text-xs`}
                        title={m.id}
                      >
                        #{m.id.slice(0, 8).toUpperCase()}
                      </td>
                      <td className={tableCellCls}>
                        <div className="flex items-center gap-2">
                          {m.meterType === 'water' ? (
                            <Droplets size={15} className="text-blue-500" />
                          ) : (
                            <Zap size={15} className="text-amber-500" />
                          )}
                          <span className="font-medium text-on-surface">
                            {m.meterType === 'water' ? 'Agua' : 'Luz'}
                          </span>
                        </div>
                      </td>
                      <td className={`${tableCellCls} text-on-surface-medium`}>
                        {m.department?.name || 'N/A'}
                      </td>
                      <td className={tableCellCls}>
                        <button
                          onClick={() => {
                            setReadingMeterId(m.id);
                            setReadingValue('');
                            setReadingDate(todayStr());
                            setReadingModalOpen(true);
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-primary-600 dark:text-primary-300 bg-primary-50 dark:bg-primary-950/50 hover:bg-primary-100 dark:hover:bg-primary-900/60 rounded-lg transition-all duration-150"
                          title="Agregar Lectura"
                        >
                          <Plus size={13} />
                          Lectura
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}

      {tab === 'payments' && (
        <>
          {payments.length > 0 && (
            <div className="mb-6 bg-surface rounded-2xl border border-border p-5 flex items-center gap-4 shadow-sm">
              <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-emerald-50 dark:from-emerald-950/30 to-emerald-100 dark:to-emerald-900/40 flex items-center justify-center ring-1 ring-emerald-200/50 dark:ring-emerald-700/40">
                <DollarSign
                  size={22}
                  className="text-emerald-600 dark:text-emerald-400"
                />
              </div>
              <div>
                <p className="text-[13px] text-on-surface-muted">
                  Total recaudado
                </p>
                <p className="text-2xl font-bold text-on-surface tracking-tight">
                  S/ {totalPayments.toFixed(2)}
                </p>
              </div>
            </div>
          )}

          {payments.length === 0 ? (
            <EmptyState
              icon={CreditCard}
              title="Sin pagos"
              description="Registra pagos asociados a contratos de esta propiedad."
            />
          ) : (
            <div className={tableContainerCls}>
              <table className="w-full text-sm">
                <thead>
                  <tr className={tableHeaderCls}>
                    <th className={tableHeaderCellCls}>Tipo</th>
                    <th
                      className={`${tableHeaderCellCls} hidden md:table-cell`}
                    >
                      Contrato
                    </th>
                    <th
                      className={`${tableHeaderCellCls} hidden lg:table-cell`}
                    >
                      Descripcion
                    </th>
                    <th className={tableHeaderCellCls}>Fecha</th>
                    <th className="text-right px-4 md:px-5 py-3 text-[13px] font-semibold text-on-surface-medium uppercase tracking-wider whitespace-nowrap">
                      Monto
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {payments.map((p) => (
                    <tr key={p.id} className={tableRowCls}>
                      <td className={tableCellCls}>
                        <span
                          className={`inline-flex items-center text-xs font-semibold px-2.5 py-1 rounded-full ${p.amount < 0 ? 'bg-rose-100 dark:bg-rose-900/40 text-rose-700 dark:text-rose-300' : 'bg-emerald-100 dark:bg-emerald-900/40 text-emerald-700 dark:text-emerald-300'}`}
                        >
                          {p.amount < 0 ? 'Reembolso' : 'Pago'}
                        </span>
                      </td>
                      <td
                        className={`${tableCellCls} hidden md:table-cell text-on-surface-medium`}
                        title={p.contract?.id}
                      >
                        {p.contract?.tenant?.name || 'N/A'}
                        {p.contract?.id && (
                          <span className="ml-1.5 font-mono text-xs text-on-surface-faint">
                            #{p.contract.id.slice(0, 8).toUpperCase()}
                          </span>
                        )}
                      </td>
                      <td
                        className={`${tableCellCls} hidden lg:table-cell text-on-surface-medium max-w-xs truncate`}
                      >
                        {p.description || '-'}
                      </td>
                      <td className={`${tableCellCls} text-on-surface-medium`}>
                        {formatDate(p.date)}
                      </td>
                      <td
                        className={`${tableCellCls} text-right font-semibold text-emerald-600 dark:text-emerald-400`}
                      >
                        S/ {p.amount.toFixed(2)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}

      <div className="mt-6">
        <SealCard
          propertyId={property.id}
          sealSupplyCode={property.sealSupplyCode}
          sealLastSyncedAt={property.sealLastSyncedAt}
          sealLastSyncError={property.sealLastSyncError}
          onPropertyUpdate={(p) => setProperty(p as unknown as Property)}
        />
      </div>

      <Modal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        title={modalTitle[tab]}
      >
        <form onSubmit={submitHandler[tab]} className="space-y-4">
          {tab === 'departments' && (
            <>
              <div>
                <label className="block text-[13px] font-medium text-on-surface-medium mb-1.5">
                  Nombre
                </label>
                <input
                  type="text"
                  value={deptName}
                  onChange={(e) => setDeptName(e.target.value)}
                  placeholder="Depto 101"
                  required
                  className={inputCls}
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[13px] font-medium text-on-surface-medium mb-1.5">
                    Piso
                  </label>
                  <input
                    type="number"
                    value={deptFloor}
                    onChange={(e) => setDeptFloor(e.target.value)}
                    placeholder="1"
                    required
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className="block text-[13px] font-medium text-on-surface-medium mb-1.5">
                    N Habitaciones
                  </label>
                  <input
                    type="number"
                    value={deptRooms}
                    onChange={(e) => setDeptRooms(e.target.value)}
                    placeholder="2"
                    required
                    className={inputCls}
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[13px] font-medium text-on-surface-medium mb-1.5">
                    Lectura Inicial Agua
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={deptWaterReading}
                    onChange={(e) => setDeptWaterReading(e.target.value)}
                    placeholder="0"
                    required
                    className={inputCls}
                  />
                  <label className="block text-[13px] font-medium text-on-surface-medium mb-1.5 mt-2">
                    Fecha Lectura Agua
                  </label>
                  <DatePicker
                    value={deptWaterReadingDate}
                    onChange={setDeptWaterReadingDate}
                    required
                  />
                </div>
                <div>
                  <label className="block text-[13px] font-medium text-on-surface-medium mb-1.5">
                    Lectura Inicial Luz
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={deptLightReading}
                    onChange={(e) => setDeptLightReading(e.target.value)}
                    placeholder="0"
                    required
                    className={inputCls}
                  />
                  <label className="block text-[13px] font-medium text-on-surface-medium mb-1.5 mt-2">
                    Fecha Lectura Luz
                  </label>
                    <DatePicker
                    value={deptLightReadingDate}
                    onChange={setDeptLightReadingDate}
                    required
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[13px] font-medium text-on-surface-medium mb-1.5">
                    Mes de Facturación
                  </label>
                  <select
                    value={deptInitialBillingMonth}
                    onChange={(e) =>
                      setDeptInitialBillingMonth(Number(e.target.value))
                    }
                    required
                    className={inputCls}
                  >
                    {[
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
                    ].map((n, i) => (
                      <option key={i + 1} value={i + 1}>
                        {n}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[13px] font-medium text-on-surface-medium mb-1.5">
                    Año de Facturación
                  </label>
                  <input
                    type="number"
                    value={deptInitialBillingYear}
                    onChange={(e) =>
                      setDeptInitialBillingYear(Number(e.target.value))
                    }
                    required
                    min={2000}
                    max={2100}
                    className={inputCls}
                  />
                </div>
              </div>
            </>
          )}

          {tab === 'tenants' && (
            <>
              <div className="pb-3 mb-1 border-b border-border-light">
                <h4 className="text-[13px] font-semibold text-on-surface-strong uppercase tracking-wider">
                  Datos del Inquilino
                </h4>
              </div>
              <div>
                <label className="block text-[13px] font-medium text-on-surface-medium mb-1.5">
                  Nombre
                </label>
                <input
                  type="text"
                  value={tenantName}
                  onChange={(e) => setTenantName(e.target.value)}
                  required
                  className={inputCls}
                />
              </div>
              <div>
                <label className="block text-[13px] font-medium text-on-surface-medium mb-1.5">
                  Email (Opcional)
                </label>
                <input
                  type="email"
                  value={tenantEmail}
                  onChange={(e) => setTenantEmail(e.target.value)}
                  className={inputCls}
                />
              </div>
              <div>
                <label className="block text-[13px] font-medium text-on-surface-medium mb-1.5">
                  Telefono
                </label>
                <input
                  type="text"
                  value={tenantPhone}
                  onChange={(e) => setTenantPhone(e.target.value)}
                  required
                  className={inputCls}
                />
              </div>
              <div>
                <label className="block text-[13px] font-medium text-on-surface-medium mb-1.5">
                  Documento de Identidad
                </label>
                <input
                  type="text"
                  value={tenantDocumentId}
                  onChange={(e) => setTenantDocumentId(e.target.value)}
                  placeholder="DNI 12345678"
                  required
                  className={inputCls}
                />
              </div>

              <div className="pb-3 mb-1 border-b border-border-light pt-2">
                <h4 className="text-[13px] font-semibold text-on-surface-strong uppercase tracking-wider">
                  Contrato
                </h4>
              </div>
              <div>
                <label className="block text-[13px] font-medium text-on-surface-medium mb-1.5">
                  Departamento
                </label>
                <select
                  value={contractDeptId}
                  onChange={(e) => setContractDeptId(e.target.value)}
                  required
                  className={inputCls}
                >
                  <option value="">Seleccionar...</option>
                  {departments
                    .filter((d) => d.isAvailable)
                    .map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name}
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
                    value={contractAdvance}
                    onChange={(e) => setContractAdvance(e.target.value)}
                    placeholder="0.00"
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className="block text-[13px] font-medium text-on-surface-medium mb-1.5">
                    Garantia
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    value={contractGuarantee}
                    onChange={(e) => setContractGuarantee(e.target.value)}
                    placeholder="0.00"
                    className={inputCls}
                  />
                </div>
              </div>
            </>
          )}

          {tab === 'meters' && (
            <>
              <div>
                <label className="block text-[13px] font-medium text-on-surface-medium mb-1.5">
                  Tipo de Medidor
                </label>
                <select
                  value={meterType}
                  onChange={(e) =>
                    setMeterType(e.target.value as 'light' | 'water')
                  }
                  className={inputCls}
                >
                  <option value="light">Luz</option>
                  <option value="water">Agua</option>
                </select>
              </div>
              <div>
                <label className="block text-[13px] font-medium text-on-surface-medium mb-1.5">
                  Departamento
                </label>
                <select
                  value={meterEntityId}
                  onChange={(e) => setMeterEntityId(e.target.value)}
                  required
                  className={inputCls}
                >
                  <option value="">Seleccionar...</option>
                  {departments.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </select>
              </div>
            </>
          )}

          {tab === 'payments' && (
            <>
              <div>
                <label className="block text-[13px] font-medium text-on-surface-medium mb-1.5">
                  Contrato
                </label>
                <select
                  value={payContractId}
                  onChange={(e) => setPayContractId(e.target.value)}
                  required
                  className={inputCls}
                >
                  <option value="">Seleccionar contrato...</option>
                  {contracts.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.tenant?.name} ({c.department?.name}) — #
                      {c.id.slice(0, 8).toUpperCase()}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[13px] font-medium text-on-surface-medium mb-1.5">
                  Monto
                </label>
                <input
                  type="number"
                  step="0.01"
                  value={payAmount}
                  onChange={(e) => setPayAmount(e.target.value)}
                  placeholder="500.00"
                  required
                  className={inputCls}
                />
              </div>
              <div>
                <label className="block text-[13px] font-medium text-on-surface-medium mb-1.5">
                  Fecha
                </label>
                <DatePicker value={payDate} onChange={setPayDate} required />
              </div>
              <div>
                <label className="block text-[13px] font-medium text-on-surface-medium mb-1.5">
                  Descripcion (opcional)
                </label>
                <input
                  type="text"
                  value={payDesc}
                  onChange={(e) => setPayDesc(e.target.value)}
                  placeholder="Pago mensual enero"
                  className={inputCls}
                />
              </div>
            </>
          )}

          <button type="submit" disabled={submitting} className={btnCls}>
            {submitting ? 'Guardando...' : 'Guardar'}
          </button>
        </form>
      </Modal>

      <Modal
        isOpen={editModalOpen}
        onClose={() => setEditModalOpen(false)}
        title="Editar Propiedad"
      >
        <form onSubmit={submitEdit} className="space-y-4">
          <div>
            <label className="block text-[13px] font-medium text-on-surface-medium mb-1.5">
              Nombre
            </label>
            <input
              type="text"
              value={editName}
              onChange={(e) => setEditName(e.target.value)}
              required
              className={inputCls}
            />
          </div>
          <div>
            <label className="block text-[13px] font-medium text-on-surface-medium mb-1.5">
              Dirección
            </label>
            <input
              type="text"
              value={editAddress}
              onChange={(e) => setEditAddress(e.target.value)}
              required
              className={inputCls}
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[13px] font-medium text-on-surface-medium mb-1.5">
                Costo por kWh (Luz)
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={editLightCost}
                onChange={(e) => setEditLightCost(e.target.value)}
                required
                className={inputCls}
              />
            </div>
            <div>
              <label className="block text-[13px] font-medium text-on-surface-medium mb-1.5">
                Costo por m³ (Agua)
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={editWaterCost}
                onChange={(e) => setEditWaterCost(e.target.value)}
                required
                className={inputCls}
              />
            </div>
          </div>
          <p className="text-[12px] text-on-surface-muted">
            Los cambios de tarifa aplican solo a recibos futuros. Recibos ya
            emitidos conservan sus montos.
          </p>
          <button type="submit" disabled={submitting} className={btnCls}>
            {submitting ? 'Guardando...' : 'Guardar Cambios'}
          </button>
        </form>
      </Modal>

      <Modal
        isOpen={readingModalOpen}
        onClose={() => setReadingModalOpen(false)}
        title="Nueva Lectura"
      >
        <form onSubmit={submitReading} className="space-y-4">
          <div>
            <label className="block text-[13px] font-medium text-on-surface-medium mb-1.5">
              Lectura
            </label>
            <input
              type="number"
              step="any"
              value={readingValue}
              onChange={(e) => setReadingValue(e.target.value)}
              placeholder="0"
              required
              className={inputCls}
            />
          </div>
          <div>
            <label className="block text-[13px] font-medium text-on-surface-medium mb-1.5">
              Fecha
            </label>
            <DatePicker
              value={readingDate}
              onChange={setReadingDate}
              required
            />
          </div>
          <button type="submit" disabled={submitting} className={btnCls}>
            {submitting ? 'Guardando...' : 'Guardar Lectura'}
          </button>
        </form>
      </Modal>
    </div>
  );
}
