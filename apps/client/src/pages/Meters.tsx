import { useState, useEffect } from 'react';
import { Gauge, Droplets, Zap, Trash2 } from 'lucide-react';
import { apiFetch, apiPost, apiDelete } from '../lib/api';
import PageHeader from '../components/PageHeader';
import EmptyState from '../components/EmptyState';
import { PageSkeleton } from '../components/Skeleton';
import Modal from '../components/Modal';
import {
  inputCls,
  btnPrimaryCls,
  tableContainerCls,
  tableHeaderCls,
  tableHeaderCellCls,
  tableRowCls,
  tableCellCls,
} from '../lib/styles';
import { showSuccess, showError } from '../lib/toast';

interface Property {
  id: string;
  name: string;
}

interface Department {
  id: string;
  name: string;
  property?: Property;
}

interface DepartmentMeter {
  id: string;
  meterType: 'light' | 'water';
  department: Department;
}

export default function Meters() {
  const [deptMeters, setDeptMeters] = useState<DepartmentMeter[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [loading, setLoading] = useState(true);

  const [modalOpen, setModalOpen] = useState(false);
  const [meterType, setMeterType] = useState<'light' | 'water'>('light');
  const [selectedId, setSelectedId] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [deletingMeter, setDeletingMeter] = useState<DepartmentMeter | null>(
    null,
  );
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    Promise.all([
      apiFetch<DepartmentMeter[]>('/department-meters'),
      apiFetch<Department[]>('/departments'),
    ])
      .then(([dm, d]) => {
        setDeptMeters(dm);
        setDepartments(d);
      })
      .catch(() => showError('No se pudieron cargar los medidores'))
      .finally(() => setLoading(false));
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedId) return;
    setSubmitting(true);
    try {
      const added = await apiPost<DepartmentMeter>('/department-meters', {
        meterType,
        departmentId: selectedId,
      });
      setDeptMeters((prev) => [...prev, added]);
      setSelectedId('');
      setModalOpen(false);
      showSuccess('Medidor agregado exitosamente');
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

  const handleDelete = async () => {
    if (!deletingMeter) return;
    setDeleting(true);
    try {
      await apiDelete(`/department-meters/${deletingMeter.id}`);
      setDeptMeters((prev) => prev.filter((m) => m.id !== deletingMeter.id));
      setDeletingMeter(null);
      showSuccess('Medidor eliminado exitosamente');
    } catch {
      showError('Error al eliminar medidor');
    } finally {
      setDeleting(false);
    }
  };

  const MeterIcon = ({ type }: { type: string }) =>
    type === 'water' ? (
      <Droplets size={16} className="text-blue-500" />
    ) : (
      <Zap size={16} className="text-amber-500" />
    );

  if (loading) return <PageSkeleton />;

  return (
    <div className="animate-fade-in">
      <PageHeader
        icon={Gauge}
        title="Medidores"
        subtitle={`${deptMeters.length} medidores en total`}
        onAdd={() => setModalOpen(true)}
        addLabel="Nuevo Medidor"
      />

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
                <th className={tableHeaderCellCls}>Tipo</th>
                <th className={tableHeaderCellCls}>Departamento</th>
                <th className={tableHeaderCellCls}>Propiedad</th>
                <th className="text-right px-4 md:px-5 py-3 text-[13px] font-semibold text-on-surface-medium uppercase tracking-wider whitespace-nowrap">
                  Acciones
                </th>
              </tr>
            </thead>
            <tbody>
              {deptMeters.map((m) => (
                <tr key={m.id} className={tableRowCls}>
                  <td className={tableCellCls}>
                    <div className="flex items-center gap-2">
                      <MeterIcon type={m.meterType} />
                      <span className="capitalize font-medium text-on-surface">
                        {m.meterType === 'water' ? 'Agua' : 'Luz'}
                      </span>
                    </div>
                  </td>
                  <td
                    className={`${tableCellCls} font-medium text-on-surface-medium`}
                  >
                    {m.department?.name || 'N/A'}
                  </td>
                  <td className={`${tableCellCls} text-on-surface-muted`}>
                    {m.department?.property?.name || 'N/A'}
                  </td>
                  <td className={`${tableCellCls} text-right`}>
                    <button
                      type="button"
                      onClick={() => setDeletingMeter(m)}
                      className="inline-flex items-center justify-center w-8 h-8 rounded-lg text-on-surface-muted hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 transition-colors"
                      title="Eliminar medidor"
                    >
                      <Trash2 size={15} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Modal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Nuevo Medidor"
      >
        <form onSubmit={handleSubmit} className="space-y-4">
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
              value={selectedId}
              onChange={(e) => setSelectedId(e.target.value)}
              required
              className={inputCls}
            >
              <option value="">Seleccionar...</option>
              {departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                  {d.property?.name ? ` — ${d.property.name}` : ''}
                </option>
              ))}
            </select>
          </div>
          <button type="submit" disabled={submitting} className={btnPrimaryCls}>
            {submitting ? 'Guardando...' : 'Agregar Medidor'}
          </button>
        </form>
      </Modal>

      <Modal
        isOpen={!!deletingMeter}
        onClose={() => setDeletingMeter(null)}
        title="Eliminar Medidor"
      >
        <div className="space-y-4">
          <p className="text-sm text-on-surface-medium">
            ¿Seguro que deseas eliminar el medidor de{' '}
            <strong className="text-on-surface">
              {deletingMeter?.meterType === 'water' ? 'Agua' : 'Luz'}
            </strong>{' '}
            de{' '}
            <strong className="text-on-surface">
              {deletingMeter?.department?.name}
            </strong>
            ? También se eliminarán todas sus lecturas asociadas.
          </p>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setDeletingMeter(null)}
              className="px-4 py-2 text-sm font-medium rounded-xl bg-surface-raised text-on-surface-medium hover:text-on-surface transition-colors"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={deleting}
              onClick={() => void handleDelete()}
              className="px-4 py-2 text-sm font-medium rounded-xl bg-red-600 hover:bg-red-700 text-white disabled:opacity-50 transition-colors"
            >
              {deleting ? 'Eliminando...' : 'Eliminar'}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
