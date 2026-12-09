import { useState, useEffect, useMemo } from 'react';
import { Link } from 'react-router-dom';
import {
  DoorOpen,
  Building2,
  Layers,
  BedDouble,
  Search,
  Pencil,
} from 'lucide-react';
import { apiFetch, apiPost, apiPatch } from '../lib/api';
import { inputCls, btnPrimaryCls } from '../lib/styles';
import PageHeader from '../components/PageHeader';
import EmptyState from '../components/EmptyState';
import { PageSkeleton } from '../components/Skeleton';
import Modal from '../components/Modal';
import DatePicker from '../components/DatePicker';
import { showSuccess, showError } from '../lib/toast';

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
  property: Property;
}

type AvailabilityFilter = 'all' | 'available' | 'occupied';

export default function Departments() {
  const [departments, setDepartments] = useState<Department[]>([]);
  const [properties, setProperties] = useState<Property[]>([]);
  const [loading, setLoading] = useState(true);

  const [searchQuery, setSearchQuery] = useState('');
  const [propertyFilter, setPropertyFilter] = useState('');
  const [availabilityFilter, setAvailabilityFilter] =
    useState<AvailabilityFilter>('all');

  const [modalOpen, setModalOpen] = useState(false);
  const [name, setName] = useState('');
  const [floor, setFloor] = useState('');
  const [rooms, setRooms] = useState('');
  const [propertyId, setPropertyId] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const today = new Date().toISOString().split('T')[0];
  const now = new Date();
  const [waterReading, setWaterReading] = useState('');
  const [electricityReading, setElectricityReading] = useState('');
  const [waterReadingDate, setWaterReadingDate] = useState(today);
  const [electricityReadingDate, setElectricityReadingDate] = useState(today);
  const [initialBillingMonth, setInitialBillingMonth] = useState(
    now.getMonth() + 1,
  );
  const [initialBillingYear, setInitialBillingYear] = useState(
    now.getFullYear(),
  );

  const [editingDept, setEditingDept] = useState<Department | null>(null);
  const [editName, setEditName] = useState('');
  const [editFloor, setEditFloor] = useState('');
  const [editRooms, setEditRooms] = useState('');
  const [editPropertyId, setEditPropertyId] = useState('');
  const [editSubmitting, setEditSubmitting] = useState(false);

  useEffect(() => {
    Promise.all([
      apiFetch<Department[]>('/departments'),
      apiFetch<Property[]>('/properties'),
    ])
      .then(([d, p]) => {
        setDepartments(d);
        setProperties(p);
      })
      .catch(() => showError('No se pudieron cargar los datos'))
      .finally(() => setLoading(false));
  }, []);

  const filteredDepartments = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return departments.filter((d) => {
      if (
        propertyFilter &&
        (d.property?.id ?? d.propertyId) !== propertyFilter
      ) {
        return false;
      }
      if (availabilityFilter === 'available' && !d.isAvailable) return false;
      if (availabilityFilter === 'occupied' && d.isAvailable) return false;
      if (q) {
        const matchesName = d.name.toLowerCase().includes(q);
        const matchesProp = d.property?.name?.toLowerCase().includes(q);
        if (!matchesName && !matchesProp) return false;
      }
      return true;
    });
  }, [departments, searchQuery, propertyFilter, availabilityFilter]);

  const availableCount = useMemo(
    () => departments.filter((d) => d.isAvailable).length,
    [departments],
  );
  const occupiedCount = departments.length - availableCount;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (
      !name.trim() ||
      floor === '' ||
      rooms === '' ||
      !propertyId ||
      waterReading === '' ||
      electricityReading === '' ||
      !waterReadingDate ||
      !electricityReadingDate
    ) {
      return;
    }
    setSubmitting(true);
    try {
      const added = await apiPost<Department>('/departments', {
        name: name.trim(),
        floor: Number(floor),
        numberOfRooms: Number(rooms),
        propertyId,
        initialWaterReading: Number(waterReading),
        initialWaterReadingDate: waterReadingDate,
        initialElectricityReading: Number(electricityReading),
        initialElectricityReadingDate: electricityReadingDate,
        initialBillingMonth,
        initialBillingYear,
      });
      setDepartments((prev) => [...prev, added]);
      setName('');
      setFloor('');
      setRooms('');
      setPropertyId('');
      setWaterReading('');
      setElectricityReading('');
      const nowStr = new Date().toISOString().split('T')[0];
      setWaterReadingDate(nowStr);
      setElectricityReadingDate(nowStr);
      setInitialBillingMonth(new Date().getMonth() + 1);
      setInitialBillingYear(new Date().getFullYear());
      setModalOpen(false);
      showSuccess('Departamento creado exitosamente');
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

  const openEditModal = (e: React.MouseEvent, dept: Department) => {
    e.preventDefault();
    e.stopPropagation();
    setEditingDept(dept);
    setEditName(dept.name);
    setEditFloor(String(dept.floor));
    setEditRooms(String(dept.numberOfRooms));
    setEditPropertyId(dept.property?.id ?? dept.propertyId ?? '');
  };

  const handleEditSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (
      !editingDept ||
      !editName.trim() ||
      editFloor === '' ||
      editRooms === '' ||
      !editPropertyId
    ) {
      return;
    }
    setEditSubmitting(true);
    try {
      const updated = await apiPatch<Department>(
        `/departments/${editingDept.id}`,
        {
          name: editName.trim(),
          floor: Number(editFloor),
          numberOfRooms: Number(editRooms),
          propertyId: editPropertyId,
        },
      );
      setDepartments((prev) =>
        prev.map((d) => (d.id === updated.id ? updated : d)),
      );
      setEditingDept(null);
      showSuccess('Departamento actualizado exitosamente');
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg.includes('already exists')) {
        showError('Ya existe un departamento con ese nombre en esta propiedad');
      } else {
        showError('Error al actualizar departamento');
      }
    } finally {
      setEditSubmitting(false);
    }
  };

  if (loading) return <PageSkeleton />;

  const hasActiveFilters =
    searchQuery.trim() !== '' ||
    propertyFilter !== '' ||
    availabilityFilter !== 'all';

  return (
    <div className="animate-fade-in">
      <PageHeader
        icon={DoorOpen}
        title="Departamentos"
        subtitle={`${departments.length} registrados · ${availableCount} disponibles · ${occupiedCount} ocupados`}
        onAdd={() => setModalOpen(true)}
        addLabel="Nuevo Departamento"
      />

      {departments.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-5">
          <div className="relative">
            <Search
              size={15}
              className="absolute left-3.5 top-1/2 -translate-y-1/2 text-on-surface-faint pointer-events-none"
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar departamento o propiedad..."
              className={`${inputCls} pl-9`}
            />
          </div>
          <select
            value={propertyFilter}
            onChange={(e) => setPropertyFilter(e.target.value)}
            className={inputCls}
            aria-label="Filtrar por propiedad"
          >
            <option value="">Todas las propiedades</option>
            {properties.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
          <select
            value={availabilityFilter}
            onChange={(e) =>
              setAvailabilityFilter(e.target.value as AvailabilityFilter)
            }
            className={inputCls}
            aria-label="Filtrar por disponibilidad"
          >
            <option value="all">Todos los estados</option>
            <option value="available">Disponibles ({availableCount})</option>
            <option value="occupied">Ocupados ({occupiedCount})</option>
          </select>
        </div>
      )}

      {departments.length === 0 ? (
        <EmptyState
          icon={DoorOpen}
          title="Sin departamentos"
          description="Agrega departamentos a tus propiedades para comenzar."
        />
      ) : filteredDepartments.length === 0 ? (
        <div className="space-y-3">
          <EmptyState
            icon={DoorOpen}
            title="Sin resultados"
            description="No se encontraron departamentos con los filtros seleccionados."
          />
          {hasActiveFilters && (
            <div className="text-center">
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setPropertyFilter('');
                  setAvailabilityFilter('all');
                }}
                className="text-sm font-medium text-primary-600 hover:underline"
              >
                Limpiar filtros
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 md:gap-4">
          {filteredDepartments.map((d) => (
            <Link
              key={d.id}
              to={`/departments/${d.id}`}
              className="group block bg-surface rounded-2xl border border-border p-5 hover:shadow-lg hover:shadow-shadow hover:-translate-y-0.5 hover:border-primary-200/60 dark:hover:border-primary-800/40 transition-all duration-200"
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
                    <h3 className="font-semibold text-on-surface group-hover:text-primary-600 transition-colors truncate">
                      {d.name}
                    </h3>
                    <span
                      className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold flex-shrink-0 ${
                        d.isAvailable
                          ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 ring-1 ring-emerald-200/50 dark:ring-emerald-700/40'
                          : 'bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 ring-1 ring-red-200/50 dark:ring-red-700/40'
                      }`}
                    >
                      {d.isAvailable ? 'Disponible' : 'Ocupado'}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 text-[13px] text-on-surface-muted mt-0.5">
                    <Building2 size={13} className="flex-shrink-0" />
                    <span className="truncate">
                      {d.property?.name || 'N/A'}
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={(e) => openEditModal(e, d)}
                  className="inline-flex items-center justify-center w-8 h-8 rounded-lg text-on-surface-faint hover:text-on-surface hover:bg-surface-raised transition-colors flex-shrink-0"
                  title="Editar departamento"
                >
                  <Pencil size={14} />
                </button>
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
            </Link>
          ))}
        </div>
      )}

      <Modal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Nuevo Departamento"
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-[13px] font-medium text-on-surface-medium mb-1.5">
              Nombre
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Depto 101"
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
                value={floor}
                onChange={(e) => setFloor(e.target.value)}
                placeholder="1"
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
                value={rooms}
                onChange={(e) => setRooms(e.target.value)}
                placeholder="2"
                required
                className={inputCls}
              />
            </div>
          </div>
          <div>
            <label className="block text-[13px] font-medium text-on-surface-medium mb-1.5">
              Propiedad
            </label>
            <select
              value={propertyId}
              onChange={(e) => setPropertyId(e.target.value)}
              required
              className={inputCls}
            >
              <option value="">Seleccionar propiedad...</option>
              {properties.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>
          <div className="pt-2">
            <p className="text-[13px] font-semibold text-on-surface-medium mb-3">
              Lecturas Iniciales
            </p>
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[13px] font-medium text-on-surface-medium mb-1.5">
                    Lectura Inicial Agua
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={waterReading}
                    onChange={(e) => setWaterReading(e.target.value)}
                    placeholder="0"
                    required
                    className={inputCls}
                  />
                  <label className="block text-[13px] font-medium text-on-surface-medium mb-1.5 mt-2">
                    Fecha Lectura Agua
                  </label>
                  <DatePicker
                    value={waterReadingDate}
                    onChange={setWaterReadingDate}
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
                    value={electricityReading}
                    onChange={(e) => setElectricityReading(e.target.value)}
                    placeholder="0"
                    required
                    className={inputCls}
                  />
                  <label className="block text-[13px] font-medium text-on-surface-medium mb-1.5 mt-2">
                    Fecha Lectura Luz
                  </label>
                  <DatePicker
                    value={electricityReadingDate}
                    onChange={setElectricityReadingDate}
                    required
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[13px] font-medium text-on-surface-medium mb-1.5">
                    Mes de Facturación
                  </label>
                  <select
                    value={initialBillingMonth}
                    onChange={(e) =>
                      setInitialBillingMonth(Number(e.target.value))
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
                    value={initialBillingYear}
                    onChange={(e) =>
                      setInitialBillingYear(Number(e.target.value))
                    }
                    required
                    className={inputCls}
                    min={2000}
                    max={2100}
                  />
                </div>
              </div>
            </div>
          </div>
          <button type="submit" disabled={submitting} className={btnPrimaryCls}>
            {submitting ? 'Guardando...' : 'Guardar Departamento'}
          </button>
        </form>
      </Modal>

      <Modal
        isOpen={!!editingDept}
        onClose={() => setEditingDept(null)}
        title="Editar Departamento"
      >
        <form onSubmit={handleEditSubmit} className="space-y-4">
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
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[13px] font-medium text-on-surface-medium mb-1.5">
                Piso
              </label>
              <input
                type="number"
                step="1"
                value={editFloor}
                onChange={(e) => setEditFloor(e.target.value)}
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
                value={editRooms}
                onChange={(e) => setEditRooms(e.target.value)}
                required
                className={inputCls}
              />
            </div>
          </div>
          <div>
            <label className="block text-[13px] font-medium text-on-surface-medium mb-1.5">
              Propiedad
            </label>
            <select
              value={editPropertyId}
              onChange={(e) => setEditPropertyId(e.target.value)}
              required
              className={inputCls}
            >
              <option value="">Seleccionar propiedad...</option>
              {properties.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>
          <button
            type="submit"
            disabled={editSubmitting}
            className={btnPrimaryCls}
          >
            {editSubmitting ? 'Guardando...' : 'Guardar Cambios'}
          </button>
        </form>
      </Modal>
    </div>
  );
}
