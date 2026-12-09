import { useState, useEffect, useMemo } from 'react';
import { Link } from 'react-router-dom';
import {
  FileText,
  Calendar,
  DollarSign,
  Receipt,
  Scale,
  Pencil,
  DoorOpen,
  Building2,
  ArrowUpRight,
  Search,
} from 'lucide-react';
import { apiFetch, apiPatch, apiPost } from '../lib/api';
import PageHeader from '../components/PageHeader';
import EmptyState from '../components/EmptyState';
import { PageSkeleton } from '../components/Skeleton';
import Modal from '../components/Modal';
import { inputCls, btnCls } from '../lib/styles';
import DatePicker from '../components/DatePicker';
import { showSuccess, showError } from '../lib/toast';
import { formatDate } from '../lib/utils';

interface Tenant {
  id: string;
  name: string;
}
interface Property {
  id: string;
  name: string;
}
interface Department {
  id: string;
  name: string;
  isAvailable?: boolean;
  property?: Property;
}
interface Contract {
  id: string;
  startDate: string;
  endDate: string;
  rentAmount: number | string;
  advancePayment: number | string;
  guaranteeDeposit: number | string;
  status?: 'active' | 'terminated';
  tenant: Tenant;
  department: Department;
  balance?: number;
}

type ContractFilter = 'all' | 'active' | 'expired' | 'terminated';

function getContractState(
  c: Contract,
  today: string,
): 'active' | 'expired' | 'terminated' {
  if (c.status === 'terminated') return 'terminated';
  if (c.endDate.slice(0, 10) < today) return 'expired';
  return 'active';
}
interface LedgerSnapshot {
  balance: number;
}
interface ReceiptItem {
  description: string;
  amount: number;
}
interface GeneratedReceipt {
  contractId: string;
  tenantName: string;
  departmentName: string;
  propertyAddress: string;
  period: string;
  items: ReceiptItem[];
  totalPayments: number;
  totalDue: number;
  balance: number;
}
interface SettlementResult {
  contractId: string;
  tenantName: string;
  departmentName: string;
  totalCharges: number;
  totalPayments: number;
  advancePaymentUsed: boolean;
  guaranteeDeduction: number;
  finalBalance: number;
}

export default function Contracts() {
  const [contracts, setContracts] = useState<Contract[]>([]);
  const [tenants, setTenants] = useState<Tenant[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<ContractFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [rentAmount, setRentAmount] = useState('');
  const [advance, setAdvance] = useState('');
  const [guarantee, setGuarantee] = useState('');
  const [tenantId, setTenantId] = useState('');
  const [departmentId, setDepartmentId] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [editModalOpen, setEditModalOpen] = useState(false);
  const [editingContract, setEditingContract] = useState<Contract | null>(null);
  const [editStartDate, setEditStartDate] = useState('');
  const [editEndDate, setEditEndDate] = useState('');
  const [editRentAmount, setEditRentAmount] = useState('');
  const [editAdvance, setEditAdvance] = useState('');
  const [editGuarantee, setEditGuarantee] = useState('');
  const [editSubmitting, setEditSubmitting] = useState(false);

  const [receiptModal, setReceiptModal] = useState(false);
  const [settlementModal, setSettlementModal] = useState(false);
  const [selectedContract, setSelectedContract] = useState<Contract | null>(
    null,
  );
  const [receiptMonth, setReceiptMonth] = useState(
    String(new Date().getMonth() + 1),
  );
  const [receiptYear, setReceiptYear] = useState(
    String(new Date().getFullYear()),
  );
  const [receipt, setReceipt] = useState<GeneratedReceipt | null>(null);
  const [actualEndDate, setActualEndDate] = useState(
    new Date().toISOString().split('T')[0],
  );
  const [settlement, setSettlement] = useState<SettlementResult | null>(null);
  const [modalLoading, setModalLoading] = useState(false);

  useEffect(() => {
    Promise.all([
      apiFetch<Contract[]>('/contracts'),
      apiFetch<Tenant[]>('/tenants'),
      apiFetch<Department[]>('/departments'),
    ])
      .then(async ([c, t, d]) => {
        setTenants(t);
        setDepartments(d);

        // Fetch balance for each contract
        const contractsWithBalance = await Promise.all(
          c.map(async (contract) => {
            try {
              const ledger = await apiFetch<LedgerSnapshot>(
                `/contracts/${contract.id}/ledger`,
              );
              return { ...contract, balance: ledger.balance };
            } catch {
              return contract;
            }
          }),
        );
        setContracts(contractsWithBalance);
      })
      .catch(() => showError('No se pudieron cargar los datos'))
      .finally(() => setLoading(false));
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!startDate || !endDate || !rentAmount || !tenantId || !departmentId)
      return;
    setSubmitting(true);
    try {
      const added = await apiPost<Contract>('/contracts', {
        startDate,
        endDate,
        rentAmount: Number(rentAmount),
        advancePayment: Number(advance) || 0,
        guaranteeDeposit: Number(guarantee) || 0,
        tenantId: tenantId,
        departmentId: departmentId,
      });
      setContracts((prev) => [...prev, added]);
      setDepartments((prev) =>
        prev.map((d) =>
          d.id === departmentId ? { ...d, isAvailable: false } : d,
        ),
      );
      setModalOpen(false);
      setStartDate('');
      setEndDate('');
      setRentAmount('');
      setAdvance('');
      setGuarantee('');
      setTenantId('');
      setDepartmentId('');
      showSuccess('Contrato creado exitosamente');
    } catch {
      showError('Error al crear contrato');
    } finally {
      setSubmitting(false);
    }
  };

  const openEditModal = (contract: Contract) => {
    setEditingContract(contract);
    setEditStartDate(contract.startDate.slice(0, 10));
    setEditEndDate(contract.endDate.slice(0, 10));
    setEditRentAmount(String(contract.rentAmount));
    setEditAdvance(String(contract.advancePayment));
    setEditGuarantee(String(contract.guaranteeDeposit));
    setEditModalOpen(true);
  };

  const handleEditSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingContract || !editStartDate || !editEndDate || !editRentAmount) {
      return;
    }

    setEditSubmitting(true);
    try {
      const updated = await apiPatch<Contract>(
        `/contracts/${editingContract.id}`,
        {
          startDate: editStartDate,
          endDate: editEndDate,
          rentAmount: Number(editRentAmount),
          advancePayment: Number(editAdvance) || 0,
          guaranteeDeposit: Number(editGuarantee) || 0,
        },
      );
      setContracts((prev) =>
        prev.map((contract) =>
          contract.id === updated.id ? { ...contract, ...updated } : contract,
        ),
      );
      setEditModalOpen(false);
      setEditingContract(null);
      showSuccess('Contrato actualizado exitosamente');
    } catch {
      showError('Error al actualizar contrato');
    } finally {
      setEditSubmitting(false);
    }
  };

  const handleGenerateReceipt = async () => {
    if (!selectedContract) return;
    setModalLoading(true);
    try {
      const data = await apiFetch<GeneratedReceipt>(
        `/contracts/${selectedContract.id}/receipts?month=${receiptMonth}&year=${receiptYear}`,
      );
      setReceipt(data);
    } catch {
      showError('Error al generar recibo');
    } finally {
      setModalLoading(false);
    }
  };

  const handleCalculateSettlement = async () => {
    if (!selectedContract) return;
    setModalLoading(true);
    try {
      const data = await apiFetch<SettlementResult>(
        `/contracts/${selectedContract.id}/settlement?actualEndDate=${actualEndDate}`,
      );
      setSettlement(data);
    } catch {
      showError('Error al calcular liquidacion');
    } finally {
      setModalLoading(false);
    }
  };

  const formatMoney = (amount: number | string) =>
    Number(amount || 0).toFixed(2);

  const today = new Date().toISOString().slice(0, 10);

  const counts = useMemo(() => {
    let active = 0;
    let expired = 0;
    let terminated = 0;
    for (const c of contracts) {
      const st = getContractState(c, today);
      if (st === 'active') active++;
      else if (st === 'expired') expired++;
      else terminated++;
    }
    return { active, expired, terminated };
  }, [contracts, today]);

  const filteredContracts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const order: Record<'active' | 'expired' | 'terminated', number> = {
      active: 0,
      expired: 1,
      terminated: 2,
    };
    return contracts
      .filter((c) => {
        const st = getContractState(c, today);
        if (statusFilter !== 'all' && st !== statusFilter) return false;
        if (q) {
          const haystack = [
            c.tenant?.name,
            c.department?.name,
            c.department?.property?.name,
            c.id,
          ]
            .filter(Boolean)
            .join(' ')
            .toLowerCase();
          if (!haystack.includes(q)) return false;
        }
        return true;
      })
      .sort(
        (a, b) =>
          order[getContractState(a, today)] -
            order[getContractState(b, today)] ||
          b.startDate.localeCompare(a.startDate),
      );
  }, [contracts, statusFilter, searchQuery, today]);

  const statusMeta: Record<
    'active' | 'expired' | 'terminated',
    { label: string; cls: string }
  > = {
    active: {
      label: 'Activo',
      cls: 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 ring-1 ring-emerald-200/70 dark:ring-emerald-700/40',
    },
    expired: {
      label: 'Vencido',
      cls: 'bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 ring-1 ring-amber-200/70 dark:ring-amber-700/40',
    },
    terminated: {
      label: 'Terminado',
      cls: 'bg-surface-raised text-on-surface-muted ring-1 ring-border',
    },
  };

  if (loading) return <PageSkeleton />;

  return (
    <div className="animate-fade-in">
      <PageHeader
        icon={FileText}
        title="Contratos"
        subtitle={`${counts.active} activos · ${counts.expired} vencidos · ${counts.terminated} terminados`}
        onAdd={() => setModalOpen(true)}
        addLabel="Nuevo Contrato"
      />

      {contracts.length > 0 && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5">
          <div className="flex gap-1 bg-surface-raised/80 p-1 rounded-xl w-fit overflow-x-auto">
            {(
              [
                { key: 'all', label: `Todos (${contracts.length})` },
                { key: 'active', label: `Activos (${counts.active})` },
                { key: 'expired', label: `Vencidos (${counts.expired})` },
                {
                  key: 'terminated',
                  label: `Terminados (${counts.terminated})`,
                },
              ] as const
            ).map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={() => setStatusFilter(tab.key)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all duration-150 whitespace-nowrap ${
                  statusFilter === tab.key
                    ? 'bg-surface text-on-surface shadow-sm ring-1 ring-black/[0.04] dark:ring-white/[0.08]'
                    : 'text-on-surface-muted hover:text-on-surface-medium'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
          <div className="relative sm:w-64">
            <Search
              size={14}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-on-surface-faint pointer-events-none"
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar inquilino o depto..."
              className={`${inputCls} pl-8 py-2 text-xs`}
            />
          </div>
        </div>
      )}

      {contracts.length === 0 ? (
        <EmptyState
          icon={FileText}
          title="Sin contratos"
          description="Crea un contrato asociando inquilinos con departamentos."
        />
      ) : filteredContracts.length === 0 ? (
        <EmptyState
          icon={FileText}
          title="Sin resultados"
          description="No hay contratos que coincidan con el filtro seleccionado."
        />
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 md:gap-5">
          {filteredContracts.map((c) => {
            const state = getContractState(c, today);
            const meta = statusMeta[state];
            const shortCode = c.id.slice(0, 8).toUpperCase();
            return (
              <div
                key={c.id}
                className={`bg-surface rounded-2xl border border-border p-5 hover:shadow-lg hover:shadow-shadow transition-all duration-200 flex flex-col ${
                  state === 'terminated' ? 'opacity-80' : ''
                }`}
              >
                <div className="flex items-center justify-between gap-2 mb-3">
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className={`inline-flex items-center text-[11px] font-semibold px-2.5 py-0.5 rounded-full flex-shrink-0 ${meta.cls}`}
                    >
                      {meta.label}
                    </span>
                    {c.department?.id && state !== 'terminated' ? (
                      <Link
                        to={`/departments/${c.department.id}/billing`}
                        className="inline-flex items-center gap-1 text-xs font-mono text-on-surface-muted hover:text-primary-600 dark:hover:text-primary-400 transition-colors truncate"
                        title={`Abrir facturación · Contrato ${c.id}`}
                      >
                        #{shortCode}
                        <ArrowUpRight size={12} className="flex-shrink-0" />
                      </Link>
                    ) : (
                      <span
                        className="text-xs font-mono text-on-surface-faint truncate"
                        title={`Contrato ${c.id}`}
                      >
                        #{shortCode}
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => openEditModal(c)}
                    className="w-8 h-8 inline-flex items-center justify-center rounded-lg text-on-surface-faint hover:text-on-surface hover:bg-surface-raised active:scale-95 transition-all duration-150 flex-shrink-0"
                    aria-label="Editar contrato"
                    title="Editar contrato"
                  >
                    <Pencil size={15} />
                  </button>
                </div>

                {c.tenant?.id ? (
                  <Link
                    to={`/tenants/${c.tenant.id}`}
                    className="font-semibold text-on-surface hover:text-primary-600 dark:hover:text-primary-400 transition-colors truncate"
                  >
                    {c.tenant.name}
                  </Link>
                ) : (
                  <h3 className="font-semibold text-on-surface truncate">
                    {c.tenant?.name}
                  </h3>
                )}

                <div className="flex items-center gap-1.5 text-[13px] text-on-surface-muted mt-1 min-w-0">
                  {c.department?.id ? (
                    <Link
                      to={`/departments/${c.department.id}`}
                      className="inline-flex items-center gap-1 hover:text-primary-600 dark:hover:text-primary-400 transition-colors truncate"
                    >
                      <DoorOpen size={13} className="flex-shrink-0" />
                      <span className="truncate">{c.department.name}</span>
                    </Link>
                  ) : (
                    <span>{c.department?.name}</span>
                  )}
                  {c.department?.property && (
                    <>
                      <span className="text-on-surface-ghost">·</span>
                      <Link
                        to={`/properties/${c.department.property.id}`}
                        className="inline-flex items-center gap-1 hover:text-primary-600 dark:hover:text-primary-400 transition-colors truncate"
                      >
                        <Building2 size={12} className="flex-shrink-0" />
                        <span className="truncate">
                          {c.department.property.name}
                        </span>
                      </Link>
                    </>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-x-4 gap-y-2 mt-4 mb-4 text-sm">
                  <div className="flex items-center gap-1.5 text-on-surface-medium">
                    <Calendar size={14} className="text-on-surface-faint" />
                    {formatDate(c.startDate)}
                  </div>
                  <div className="flex items-center gap-1.5 text-on-surface-medium">
                    <Calendar size={14} className="text-on-surface-faint" />
                    {formatDate(c.endDate)}
                  </div>
                  <div className="flex items-center gap-1.5 text-on-surface-medium">
                    <DollarSign size={14} className="text-on-surface-faint" />
                    S/ {formatMoney(c.rentAmount)}
                  </div>
                  <div className="flex items-center gap-1.5 text-on-surface-medium">
                    <DollarSign size={14} className="text-on-surface-faint" />
                    Garantia: S/ {formatMoney(c.guaranteeDeposit)}
                  </div>
                  {c.balance !== undefined && (
                    <div className="col-span-2 mt-1 p-2.5 rounded-xl bg-surface-alt ring-1 ring-border-light flex justify-between items-center">
                      <span className="text-xs font-medium text-on-surface-muted">
                        Saldo:
                      </span>
                      <span
                        className={`font-bold ${c.balance >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'}`}
                      >
                        S/ {formatMoney(c.balance)}
                      </span>
                    </div>
                  )}
                </div>

                <div className="flex gap-2 mt-auto pt-4 border-t border-border-light">
                  {c.department?.id && state !== 'terminated' ? (
                    <Link
                      to={`/departments/${c.department.id}/billing`}
                      className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 text-xs font-semibold rounded-xl bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-900/50 ring-1 ring-blue-200/60 dark:ring-blue-800/40 transition-all duration-150"
                    >
                      <Receipt size={14} /> Facturación
                    </Link>
                  ) : (
                    <button
                      onClick={() => {
                        setSelectedContract(c);
                        setReceipt(null);
                        setReceiptModal(true);
                      }}
                      className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 text-xs font-semibold rounded-xl bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-900/50 ring-1 ring-blue-200/60 dark:ring-blue-800/40 transition-all duration-150"
                    >
                      <Receipt size={14} /> Recibo
                    </button>
                  )}
                  <button
                    onClick={() => {
                      setSelectedContract(c);
                      setSettlement(null);
                      setSettlementModal(true);
                    }}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 text-xs font-semibold rounded-xl bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 ring-1 ring-emerald-200/60 dark:ring-emerald-800/40 transition-all duration-150"
                  >
                    <Scale size={14} /> Liquidacion
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <Modal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Nuevo Contrato"
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="pb-3 border-b border-border-light">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-on-surface-faint">
              Fechas del contrato
            </span>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[13px] font-medium text-on-surface-medium mb-1.5">
                Fecha Inicio
              </label>
              <DatePicker value={startDate} onChange={setStartDate} required />
            </div>
            <div>
              <label className="block text-[13px] font-medium text-on-surface-medium mb-1.5">
                Fecha Fin
              </label>
              <DatePicker value={endDate} onChange={setEndDate} required />
            </div>
          </div>
          <div className="pb-3 border-b border-border-light">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-on-surface-faint">
              Montos
            </span>
          </div>
          <div>
            <label className="block text-[13px] font-medium text-on-surface-medium mb-1.5">
              Renta Mensual
            </label>
            <input
              type="number"
              step="0.01"
              value={rentAmount}
              onChange={(e) => setRentAmount(e.target.value)}
              placeholder="1500.00"
              required
              className={inputCls}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[13px] font-medium text-on-surface-medium mb-1.5">
                Adelanto
              </label>
              <input
                type="number"
                step="0.01"
                value={advance}
                onChange={(e) => setAdvance(e.target.value)}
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
                value={guarantee}
                onChange={(e) => setGuarantee(e.target.value)}
                placeholder="0.00"
                className={inputCls}
              />
            </div>
          </div>
          <div className="pb-3 border-b border-border-light">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-on-surface-faint">
              Asignacion
            </span>
          </div>
          <div>
            <label className="block text-[13px] font-medium text-on-surface-medium mb-1.5">
              Inquilino
            </label>
            <select
              value={tenantId}
              onChange={(e) => setTenantId(e.target.value)}
              required
              className={inputCls}
            >
              <option value="">Seleccionar...</option>
              {tenants.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[13px] font-medium text-on-surface-medium mb-1.5">
              Departamento
            </label>
            <select
              value={departmentId}
              onChange={(e) => setDepartmentId(e.target.value)}
              required
              className={inputCls}
            >
              <option value="">Seleccionar...</option>
              {departments
                .filter((d) => d.isAvailable !== false)
                .map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name} - {d.property?.name}
                  </option>
                ))}
            </select>
            {departments.every((d) => d.isAvailable === false) && (
              <p className="text-xs text-amber-600 dark:text-amber-400 mt-1">
                No hay departamentos disponibles actualmente.
              </p>
            )}
          </div>
          <button type="submit" disabled={submitting} className={btnCls}>
            {submitting ? 'Guardando...' : 'Crear Contrato'}
          </button>
        </form>
      </Modal>

      <Modal
        isOpen={editModalOpen}
        onClose={() => {
          setEditModalOpen(false);
          setEditingContract(null);
        }}
        title={`Editar Contrato #${editingContract?.id ?? ''}`}
      >
        <form onSubmit={handleEditSubmit} className="space-y-4">
          <div className="pb-3 border-b border-border-light">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-on-surface-faint">
              Fechas del contrato
            </span>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[13px] font-medium text-on-surface-medium mb-1.5">
                Fecha Inicio
              </label>
              <DatePicker
                value={editStartDate}
                onChange={setEditStartDate}
                required
              />
            </div>
            <div>
              <label className="block text-[13px] font-medium text-on-surface-medium mb-1.5">
                Fecha Fin
              </label>
              <DatePicker
                value={editEndDate}
                onChange={setEditEndDate}
                required
              />
            </div>
          </div>
          <div className="pb-3 border-b border-border-light">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-on-surface-faint">
              Montos
            </span>
          </div>
          <div>
            <label className="block text-[13px] font-medium text-on-surface-medium mb-1.5">
              Renta Mensual
            </label>
            <input
              type="number"
              step="0.01"
              value={editRentAmount}
              onChange={(e) => setEditRentAmount(e.target.value)}
              placeholder="1500.00"
              required
              className={inputCls}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[13px] font-medium text-on-surface-medium mb-1.5">
                Adelanto
              </label>
              <input
                type="number"
                step="0.01"
                value={editAdvance}
                onChange={(e) => setEditAdvance(e.target.value)}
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
                value={editGuarantee}
                onChange={(e) => setEditGuarantee(e.target.value)}
                placeholder="0.00"
                className={inputCls}
              />
            </div>
          </div>
          <button type="submit" disabled={editSubmitting} className={btnCls}>
            {editSubmitting ? 'Guardando...' : 'Guardar Cambios'}
          </button>
        </form>
      </Modal>

      <Modal
        isOpen={receiptModal}
        onClose={() => setReceiptModal(false)}
        title={`Recibo - Contrato #${selectedContract?.id}`}
      >
        <div className="space-y-4">
          <div className="pb-3 border-b border-border-light">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-on-surface-faint">
              Periodo de facturacion
            </span>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[13px] font-medium text-on-surface-medium mb-1.5">
                Mes
              </label>
              <input
                type="number"
                min="1"
                max="12"
                value={receiptMonth}
                onChange={(e) => setReceiptMonth(e.target.value)}
                className={inputCls}
              />
            </div>
            <div>
              <label className="block text-[13px] font-medium text-on-surface-medium mb-1.5">
                Anio
              </label>
              <input
                type="number"
                value={receiptYear}
                onChange={(e) => setReceiptYear(e.target.value)}
                className={inputCls}
              />
            </div>
          </div>
          <button
            onClick={handleGenerateReceipt}
            disabled={modalLoading}
            className={btnCls}
          >
            {modalLoading ? 'Generando...' : 'Generar Recibo'}
          </button>
          {receipt && (
            <div className="mt-4 p-4 bg-surface-alt rounded-xl ring-1 ring-border-ring space-y-3 animate-fade-in">
              <div className="text-sm font-semibold text-on-surface">
                Periodo: {receipt.period}
              </div>
              <div className="text-sm text-on-surface-medium">
                {receipt.tenantName} - {receipt.departmentName}
              </div>
              {receipt.items.length > 0 && (
                <div className="space-y-1">
                  {receipt.items.map((item, i) => (
                    <div key={i} className="flex justify-between text-sm">
                      <span className="text-on-surface-medium">
                        {item.description}
                      </span>
                      <span className="font-medium">
                        S/ {item.amount.toFixed(2)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
              <div className="pt-3 border-t border-border space-y-1.5">
                <div className="flex justify-between text-sm">
                  <span className="text-on-surface-medium">Total a pagar</span>
                  <span className="font-semibold">
                    S/ {receipt.totalDue.toFixed(2)}
                  </span>
                </div>
                <div className="flex justify-between text-sm">
                  <span className="text-on-surface-medium">
                    Pagos realizados
                  </span>
                  <span className="font-medium text-emerald-600 dark:text-emerald-400">
                    S/ {receipt.totalPayments.toFixed(2)}
                  </span>
                </div>
                <div className="flex justify-between text-sm font-bold">
                  <span>Balance</span>
                  <span
                    className={
                      receipt.balance >= 0
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-red-600 dark:text-red-400'
                    }
                  >
                    S/ {receipt.balance.toFixed(2)}
                  </span>
                </div>
              </div>
            </div>
          )}
        </div>
      </Modal>

      <Modal
        isOpen={settlementModal}
        onClose={() => setSettlementModal(false)}
        title={`Liquidacion - Contrato #${selectedContract?.id}`}
      >
        <div className="space-y-4">
          <div className="pb-3 border-b border-border-light">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-on-surface-faint">
              Datos de liquidacion
            </span>
          </div>
          <div>
            <label className="block text-[13px] font-medium text-on-surface-medium mb-1.5">
              Fecha real de fin
            </label>
            <DatePicker value={actualEndDate} onChange={setActualEndDate} />
          </div>
          <button
            onClick={handleCalculateSettlement}
            disabled={modalLoading}
            className="w-full py-2.5 bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 disabled:bg-surface-raised disabled:text-on-surface-faint text-white text-sm font-medium rounded-xl shadow-sm shadow-emerald-600/20 transition-all duration-150"
          >
            {modalLoading ? 'Calculando...' : 'Calcular Liquidacion'}
          </button>
          {settlement && (
            <div className="mt-4 p-4 bg-surface-alt rounded-xl ring-1 ring-border-ring space-y-3 animate-fade-in">
              <div className="text-sm font-semibold text-on-surface">
                {settlement.tenantName} - {settlement.departmentName}
              </div>
              <div className="space-y-1.5">
                <div className="flex justify-between text-sm">
                  <span className="text-on-surface-medium">Total cargos</span>
                  <span className="font-medium">
                    S/ {settlement.totalCharges.toFixed(2)}
                  </span>
                </div>
                <div className="flex justify-between text-sm">
                  <span className="text-on-surface-medium">Total pagos</span>
                  <span className="font-medium text-emerald-600 dark:text-emerald-400">
                    S/ {settlement.totalPayments.toFixed(2)}
                  </span>
                </div>
                <div className="flex justify-between text-sm">
                  <span className="text-on-surface-medium">
                    Deduccion garantia
                  </span>
                  <span className="font-medium">
                    S/ {settlement.guaranteeDeduction.toFixed(2)}
                  </span>
                </div>
              </div>
              <div className="pt-3 border-t border-border">
                <div className="flex justify-between text-sm font-bold">
                  <span>Balance Final</span>
                  <span
                    className={
                      settlement.finalBalance >= 0
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-red-600 dark:text-red-400'
                    }
                  >
                    S/ {settlement.finalBalance.toFixed(2)}
                  </span>
                </div>
              </div>
            </div>
          )}
        </div>
      </Modal>
    </div>
  );
}
