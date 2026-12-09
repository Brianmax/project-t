import { useState, useEffect, useCallback } from 'react';
import { useParams, Link, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  DoorOpen,
  Trash2,
  Plus,
  FileText,
  AlertTriangle,
  Send,
  Ban,
  Wallet,
  FileDown,
  ChevronLeft,
  ChevronRight,
  Zap,
  Droplets,
  Home,
  Eye,
  RefreshCw,
  User,
} from 'lucide-react';
import { apiFetch, apiPost } from '../lib/api';
import { PageSkeleton } from '../components/Skeleton';
import EmptyState from '../components/EmptyState';
import Modal from '../components/Modal';
import Dropdown from '../components/Dropdown';
import { showSuccess, showError } from '../lib/toast';
import { inputCls, btnCls } from '../lib/styles';
import { formatDate } from '../lib/utils';
import PaymentReportModal from '../components/payments/PaymentReportModal';

interface Property {
  id: string;
  name: string;
  address: string;
}

interface Department {
  id: string;
  name: string;
  property?: Property;
}

interface Contract {
  id: string;
  startDate: string;
  endDate: string;
  rentAmount: number;
  advancePayment: number;
  guaranteeDeposit: number;
  departmentId: string;
  status: 'active' | 'terminated';
  tenant: { id: string; name: string };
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

interface ExtraCharge {
  id: string;
  description: string;
  amount: number;
  month: number;
  year: number;
  contractId: string;
  type: 'manual' | 'late_fee';
  sourceReceiptId: string | null;
  ratePerDay: number | null;
  daysOverdue: number | null;
}

interface LinkedPayment {
  id: string;
  amount: number;
  date: string;
  method: 'cash' | 'bank_transfer' | 'yape' | 'plin' | 'other';
  reference: string | null;
  description: string | null;
}

const paymentMethodLabels: Record<LinkedPayment['method'], string> = {
  cash: 'Efectivo',
  bank_transfer: 'Transferencia',
  yape: 'Yape',
  plin: 'Plin',
  other: 'Otro',
};

interface ReceiptItem {
  description: string;
  amount: number;
}

type PdfStatus = 'idle' | 'queued' | 'rendering' | 'ready' | 'failed';

interface GeneratedReceipt {
  id?: string;
  contractId: string;
  month: number;
  year: number;
  status: 'unpaid' | 'paid';
  paidAt: string | null;
  paidBy: string | null;
  tenantName: string;
  tenantDocumentId: string | null;
  departmentName: string;
  propertyAddress: string;
  period: string;
  items: ReceiptItem[];
  totalPayments: number;
  totalDue: number;
  balance: number;
  carryForwardDetails: Array<{ period: string; balance: number }> | null;
  carryForwardBalance: number;
  pdfKey: string | null;
  pdfGeneratedAt: string | null;
  pdfStatus: PdfStatus;
  pdfError: string | null;
}

interface TerminationResult {
  id: string;
  contractId: string;
  tenantName: string;
  departmentName: string;
  expectedDepartureDate: string;
  actualDepartureDate: string;
  apartmentCondition: string | null;
  advanceApplied: number;
  guaranteeDeposit: number;
  guaranteeDeduction: number;
  servicesCost: number;
  guaranteeReturn: number;
  rentRefund: number;
  createdAt: string;
}

interface LedgerReceiptSnapshot {
  id: string;
  month: number;
  year: number;
  totalDue: number;
  appliedCredit: number;
  remaining: number;
  status: 'paid' | 'unpaid';
  paidAt: string | null;
}

interface LedgerSnapshot {
  contractId: string;
  totalPaid: number;
  totalBilled: number;
  balance: number;
  receipts: LedgerReceiptSnapshot[];
  creditRemaining: number;
}

export default function DepartmentBilling() {
  const { id } = useParams<{ id: string }>();
  const departmentId = id!;
  const [searchParams] = useSearchParams();

  const now = new Date();
  const initialMonthParam = Number(searchParams.get('month'));
  const initialYearParam = Number(searchParams.get('year'));
  const [month, setMonth] = useState(
    Number.isInteger(initialMonthParam) &&
      initialMonthParam >= 1 &&
      initialMonthParam <= 12
      ? initialMonthParam
      : now.getMonth() + 1,
  );
  const [year, setYear] = useState(
    Number.isInteger(initialYearParam) &&
      initialYearParam >= 2000 &&
      initialYearParam <= 2100
      ? initialYearParam
      : now.getFullYear(),
  );

  const [department, setDepartment] = useState<Department | null>(null);
  const [contract, setContract] = useState<Contract | null>(null);
  const [consumption, setConsumption] = useState<ConsumptionData | null>(null);
  const [missingMeterTypes, setMissingMeterTypes] = useState<string[]>([]);
  const [extraCharges, setExtraCharges] = useState<ExtraCharge[]>([]);
  const [loading, setLoading] = useState(true);

  const [showDeparture, setShowDeparture] = useState(false);
  const [departureDay, setDepartureDay] = useState('');
  const [lastReadingDate, setLastReadingDate] = useState<string | null>(null);
  const [receiptMonths, setReceiptMonths] = useState<
    Array<{ month: number; year: number }>
  >([]);
  const [baselineMonth, setBaselineMonth] = useState<{
    month: number;
    year: number;
  } | null>(null);

  const [apartmentCondition, setApartmentCondition] = useState('');
  const [termination, setTermination] = useState<TerminationResult | null>(
    null,
  );
  const [terminationLoading, setTerminationLoading] = useState(false);

  const [chargeDesc, setChargeDesc] = useState('');
  const [chargeAmount, setChargeAmount] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [receiptModal, setReceiptModal] = useState(false);
  const [receipt, setReceipt] = useState<GeneratedReceipt | null>(null);
  const [previewReceipt, setPreviewReceipt] = useState<GeneratedReceipt | null>(
    null,
  );
  const [receiptLoading, setReceiptLoading] = useState(false);
  const [pdfLoading, setPdfLoading] = useState(false);
  const [pdfTimedOut, setPdfTimedOut] = useState(false);

  const [linkedPayments, setLinkedPayments] = useState<LinkedPayment[]>([]);
  const [paymentModalOpen, setPaymentModalOpen] = useState(false);
  const [reportModalOpen, setReportModalOpen] = useState(false);
  const [paymentAmount, setPaymentAmount] = useState('');
  const [paymentDate, setPaymentDate] = useState('');
  const [paymentMethod, setPaymentMethod] =
    useState<LinkedPayment['method']>('cash');
  const [paymentReference, setPaymentReference] = useState('');
  const [paymentDescription, setPaymentDescription] = useState('');
  const [paymentSubmitting, setPaymentSubmitting] = useState(false);
  const [ledger, setLedger] = useState<LedgerSnapshot | null>(null);
  const receiptStatusLabel: Record<GeneratedReceipt['status'], string> = {
    unpaid: 'No pagado',
    paid: 'Pagado',
  };
  const receiptStatusClass: Record<GeneratedReceipt['status'], string> = {
    unpaid:
      'bg-amber-100 dark:bg-amber-900/40 text-amber-700 dark:text-amber-300 ring-1 ring-amber-200/50 dark:ring-amber-700/40',
    paid: 'bg-emerald-100 dark:bg-emerald-900/40 text-emerald-700 dark:text-emerald-300 ring-1 ring-emerald-200/50 dark:ring-emerald-700/40',
  };

  const getContractStartDayForPeriod = useCallback(
    (selectedContract: Contract | null) => {
      if (!selectedContract) return null;
      const startDate = new Date(
        `${selectedContract.startDate.slice(0, 10)}T12:00:00`,
      );
      if (
        startDate.getFullYear() === year &&
        startDate.getMonth() + 1 === month &&
        startDate.getDate() > 1
      ) {
        return startDate.getDate();
      }
      return null;
    },
    [month, year],
  );

  const buildBillingParams = useCallback(
    (selectedContract: Contract | null) => {
      const params = new URLSearchParams({
        month: String(month),
        year: String(year),
      });
      const startDay = getContractStartDayForPeriod(selectedContract);
      if (departureDay) {
        params.set('startDay', String(startDay ?? 1));
        params.set('endDay', departureDay);
        params.set('prorateRent', 'true');
      } else if (startDay) {
        params.set('startDay', String(startDay));
      }
      return params;
    },
    [departureDay, getContractStartDayForPeriod, month, year],
  );

  const fetchData = useCallback(async () => {
    setReceipt(null);
    setPreviewReceipt(null);
    setLedger(null);

    try {
      const [dept, contracts, latestReading, earliestBilling] =
        await Promise.all([
          apiFetch<Department>(`/departments/${departmentId}`),
          apiFetch<Contract[]>(`/contracts?departmentId=${departmentId}`),
          apiFetch<{ date: string | null }>(
            `/departments/${departmentId}/meter-readings/latest`,
          ).catch(() => ({ date: null })),
          apiFetch<{ month: number; year: number } | null>(
            `/departments/${departmentId}/meter-readings/earliest-billing-period`,
          ).catch(() => null),
        ]);

      setDepartment(dept);
      setLastReadingDate(latestReading?.date ?? null);
      setBaselineMonth(earliestBilling ?? null);

      const today = new Date().toISOString().slice(0, 10);
      const activeContracts = contracts
        .filter((c) => c.status === 'active' && c.tenant)
        .sort((a, b) => b.startDate.localeCompare(a.startDate));
      const activeContract =
        activeContracts.find((c) => c.endDate.slice(0, 10) >= today) ??
        activeContracts[0] ??
        null;
      setContract(activeContract);

      const periodParams = buildBillingParams(activeContract);
      const cons = await apiFetch<{
        light: {
          consumption: number;
          cost: number;
          currentReading: number | null;
          previousReading: number | null;
        };
        water: {
          consumption: number;
          cost: number;
          currentReading: number | null;
          previousReading: number | null;
        };
        missingMeterTypes: string[];
      }>(
        `/departments/${departmentId}/consumption/period?${periodParams}`,
      ).catch(() => null);

      setConsumption(
        cons
          ? {
              light: {
                consumption: cons.light.consumption,
                cost: cons.light.cost,
                lastReading: cons.light.currentReading,
                prevReading: cons.light.previousReading,
              },
              water: {
                consumption: cons.water.consumption,
                cost: cons.water.cost,
                lastReading: cons.water.currentReading,
                prevReading: cons.water.previousReading,
              },
            }
          : null,
      );
      setMissingMeterTypes(cons?.missingMeterTypes ?? []);

      if (activeContract) {
        const [charges, existingTermination, months] = await Promise.all([
          apiFetch<ExtraCharge[]>(
            `/extra-charges?contractId=${activeContract.id}&month=${month}&year=${year}`,
          ),
          apiFetch<TerminationResult | null>(
            `/contracts/${activeContract.id}/termination`,
          ).catch(() => null),
          apiFetch<Array<{ month: number; year: number; status: string }>>(
            `/contracts/${activeContract.id}/receipts/months`,
          ).catch(() => []),
        ]);
        setExtraCharges(charges);
        setReceiptMonths(
          months.map(({ month: m, year: y }) => ({ month: m, year: y })),
        );

        if (existingTermination) {
          setTermination(existingTermination);
          setShowDeparture(true);
        } else {
          setTermination(null);
          if (!departureDay) {
            setShowDeparture(false);
          }
        }

        try {
          const previewParams = buildBillingParams(activeContract);
          const fetchedReceipt = await apiFetch<GeneratedReceipt>(
            `/contracts/${activeContract.id}/receipts?${previewParams}`,
          );
          setPreviewReceipt(fetchedReceipt);
          if (fetchedReceipt.id) {
            setReceipt(fetchedReceipt);
          }
        } catch {
          // No receipt data available for this period
        }

        // Fetch ledger for payment pre-fill
        try {
          const ledgerData = await apiFetch<LedgerSnapshot>(
            `/contracts/${activeContract.id}/ledger`,
          );
          setLedger(ledgerData);
        } catch {
          setLedger(null);
        }
      } else {
        setExtraCharges([]);
        setTermination(null);
        setShowDeparture(false);
      }
    } catch {
      showError('No se pudieron cargar los datos de facturacion');
    } finally {
      setLoading(false);
    }
  }, [buildBillingParams, departmentId]);

  useEffect(() => {
    setLoading(true);
    fetchData();
  }, [fetchData]);

  useEffect(() => {
    setReceipt(null);
    setPreviewReceipt(null);
    if (!termination) {
      setShowDeparture(false);
      setDepartureDay('');
    }
  }, [month, year, termination]);

  const refreshCharges = useCallback(async () => {
    if (!contract) return;
    try {
      const [charges, updatedPreview] = await Promise.all([
        apiFetch<ExtraCharge[]>(
          `/extra-charges?contractId=${contract.id}&month=${month}&year=${year}`,
        ),
        apiFetch<GeneratedReceipt>(
          `/contracts/${contract.id}/receipts?month=${month}&year=${year}`,
        ).catch(() => null),
      ]);
      setExtraCharges(charges);
      if (updatedPreview) {
        setPreviewReceipt(updatedPreview);
        if (updatedPreview.id) {
          setReceipt(updatedPreview);
        }
      }
    } catch {
      showError('Error al cargar cargos extra');
    }
  }, [contract, month, year]);

  const handleAddCharge = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!chargeDesc || !chargeAmount || !contract) return;
    setSubmitting(true);
    try {
      await apiPost('/extra-charges', {
        description: chargeDesc,
        amount: Number(chargeAmount),
        month,
        year,
        contractId: contract.id,
      });
      setChargeDesc('');
      setChargeAmount('');
      await refreshCharges();
      showSuccess('Cargo extra agregado exitosamente');
    } catch {
      showError('Error al agregar cargo extra');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteCharge = async (chargeId: string) => {
    try {
      await apiFetch(`/extra-charges/${chargeId}`, { method: 'DELETE' });
      await refreshCharges();
      showSuccess('Cargo extra eliminado exitosamente');
    } catch (err) {
      const details = err instanceof Error ? ` (${err.message})` : '';
      showError(`Error al eliminar cargo extra${details}`);
    }
  };

  const handleGenerateReceipt = useCallback(async () => {
    if (!contract) return;
    setReceiptLoading(true);
    try {
      const params = buildBillingParams(contract);
      const data = await apiFetch<GeneratedReceipt>(
        `/contracts/${contract.id}/receipts?${params}`,
        { method: 'POST' },
      );
      setReceipt(data);
      setPreviewReceipt(data);
      setReceiptModal(true);
      showSuccess('Recibo generado exitosamente');
      setReceiptMonths((prev) =>
        prev.some((p) => p.month === data.month && p.year === data.year)
          ? prev
          : [...prev, { month: data.month, year: data.year }],
      );

      // If the backend auto-enqueued a PDF regeneration (because the
      // receipt already had a PDF), start polling so the modal reflects
      // the new render landing in storage.
      if (
        data.id &&
        (data.pdfStatus === 'queued' || data.pdfStatus === 'rendering')
      ) {
        void pollPdfStatus(contract.id, data.id);
      }
    } catch (error) {
      const details = error instanceof Error ? ` (${error.message})` : '';
      showError(`Error al generar recibo${details}`);
    } finally {
      setReceiptLoading(false);
    }
  }, [buildBillingParams, contract]);

  const loadLinkedPayments = useCallback(async (receiptId: string) => {
    try {
      const list = await apiFetch<LinkedPayment[]>(
        `/receipts/${receiptId}/payments`,
      );
      setLinkedPayments(list);
    } catch {
      setLinkedPayments([]);
    }
  }, []);

  useEffect(() => {
    if (receipt?.id) {
      loadLinkedPayments(receipt.id);
    } else {
      setLinkedPayments([]);
    }
  }, [receipt?.id, loadLinkedPayments]);

  const refreshReceiptAfterPayment = useCallback(async () => {
    if (!contract) return;
    try {
      const [updatedReceipt, updatedLedger] = await Promise.all([
        apiFetch<GeneratedReceipt>(
          `/contracts/${contract.id}/receipts?${buildBillingParams(contract)}`,
        ),
        apiFetch<LedgerSnapshot>(`/contracts/${contract.id}/ledger`).catch(
          () => null,
        ),
      ]);
      setReceipt(updatedReceipt);
      setPreviewReceipt(updatedReceipt);
      if (updatedLedger) setLedger(updatedLedger);
    } catch {
      // swallow — payment recorded server-side; UI may be stale until reload
    }
  }, [contract, buildBillingParams]);

  const openPaymentModal = () => {
    if (!receipt) return;
    // Prefer ledger remaining (FIFO-aware) over receipt.balance
    let owed = -receipt.balance;
    if (ledger && receipt.id) {
      const snap = ledger.receipts.find((r) => r.id === receipt.id);
      if (snap) owed = snap.remaining;
    }
    setPaymentAmount(owed > 0 ? owed.toFixed(2) : '');
    setPaymentDate(new Date().toISOString().slice(0, 10));
    setPaymentMethod('cash');
    setPaymentReference('');
    setPaymentDescription('');
    setPaymentModalOpen(true);
  };

  const handleSubmitPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!contract || !receipt?.id || !paymentAmount || !paymentDate) return;
    setPaymentSubmitting(true);
    try {
      const body: Record<string, unknown> = {
        amount: Number(paymentAmount),
        date: paymentDate,
        method: paymentMethod,
        contractId: contract.id,
        receiptId: receipt.id,
      };
      if (paymentReference) body.reference = paymentReference;
      if (paymentDescription) body.description = paymentDescription;
      await apiPost('/payments', body);
      setPaymentModalOpen(false);
      showSuccess('Pago registrado');
      await Promise.all([
        loadLinkedPayments(receipt.id),
        refreshReceiptAfterPayment(),
      ]);
    } catch {
      showError('No se pudo registrar el pago');
    } finally {
      setPaymentSubmitting(false);
    }
  };

  const handleSendWhatsApp = () => {
    alert('WhatsApp sending will be implemented in next phase');
  };

  const pollPdfStatus = useCallback(
    async (contractId: string, receiptId: string) => {
      const start = Date.now();
      const MAX_WAIT_MS = 60_000;
      const INTERVAL_MS = 1500;

      while (Date.now() - start < MAX_WAIT_MS) {
        await new Promise((r) => setTimeout(r, INTERVAL_MS));
        try {
          const status = await apiFetch<{
            pdfStatus: PdfStatus;
            pdfGeneratedAt: string | null;
            pdfError: string | null;
          }>(`/contracts/${contractId}/receipts/${receiptId}/pdf/status`);
          setReceipt((prev) =>
            prev && prev.id === receiptId
              ? {
                  ...prev,
                  pdfStatus: status.pdfStatus,
                  pdfGeneratedAt: status.pdfGeneratedAt,
                  pdfError: status.pdfError,
                }
              : prev,
          );
          if (status.pdfStatus === 'ready' || status.pdfStatus === 'failed') {
            return status.pdfStatus;
          }
        } catch (err) {
          const details = err instanceof Error ? ` (${err.message})` : '';
          showError(`Error consultando estado del PDF${details}`);
          return 'failed' as PdfStatus;
        }
      }
      setPdfTimedOut(true);
      return 'timeout';
    },
    [],
  );

  const handleGeneratePdf = async () => {
    if (!contract || !receipt?.id) return;
    setPdfTimedOut(false);
    setPdfLoading(true);
    try {
      const queued = await apiFetch<{
        jobId: string;
        pdfStatus: PdfStatus;
      }>(`/contracts/${contract.id}/receipts/${receipt.id}/pdf`, {
        method: 'POST',
      });
      setReceipt((prev) =>
        prev ? { ...prev, pdfStatus: queued.pdfStatus, pdfError: null } : prev,
      );
      const finalStatus = await pollPdfStatus(contract.id, receipt.id);
      if (finalStatus === 'ready') {
        showSuccess('PDF listo para descargar');
      } else if (finalStatus === 'failed') {
        showError('Error al generar PDF');
      }
    } catch (err) {
      const details = err instanceof Error ? ` (${err.message})` : '';
      showError(`Error al generar PDF${details}`);
    } finally {
      setPdfLoading(false);
    }
  };

  const handleDownloadPdf = async () => {
    if (!contract || !receipt?.id) return;
    try {
      const { url } = await apiFetch<{ url: string; filename: string }>(
        `/contracts/${contract.id}/receipts/${receipt.id}/pdf`,
      );
      window.location.href = url;
    } catch (err) {
      const details = err instanceof Error ? ` (${err.message})` : '';
      showError(`Error al descargar PDF${details}`);
    }
  };

  const handleTerminate = async () => {
    if (!contract || !departureDay) return;
    setTerminationLoading(true);
    try {
      const result = await apiFetch<TerminationResult>(
        `/contracts/${contract.id}/termination`,
        {
          method: 'POST',
          body: JSON.stringify({
            actualDepartureDate,
            apartmentCondition: apartmentCondition || undefined,
            guaranteeDeduction: 0,
            servicesCost: lightCost + waterCost + extraTotal,
            proratedRentAmount: rentAmount,
          }),
        },
      );
      setTermination(result);
      setContract((prev) => (prev ? { ...prev, status: 'terminated' } : prev));
      showSuccess('Contrato cerrado exitosamente');
    } catch (err) {
      const details = err instanceof Error ? ` (${err.message})` : '';
      showError(`Error al cerrar contrato${details}`);
    } finally {
      setTerminationLoading(false);
    }
  };

  const handleCancelDeparture = () => {
    setShowDeparture(false);
    setDepartureDay('');
    setApartmentCondition('');
  };

  const isTerminated =
    contract?.status === 'terminated' || termination !== null;

  const fullRent = contract ? Number(contract.rentAmount) : 0;
  const rentAmount = (() => {
    if (!contract) return 0;
    if (showDeparture && departureDay) {
      const daysInMonth = new Date(year, month, 0).getDate();
      const daysOccupied = Number(departureDay);
      return (daysOccupied / daysInMonth) * fullRent;
    }
    return fullRent;
  })();

  const displaySource = receipt ?? previewReceipt;

  let lightCost = 0;
  let waterCost = 0;
  let lightHasReadings = false;
  let waterHasReadings = false;

  if (consumption) {
    lightCost = consumption.light.cost;
    waterCost = consumption.water.cost;
    // "Has readings" means both current AND previous reading exist so we can
    // actually compute consumption. A delta of 0 is legitimate (no usage).
    lightHasReadings =
      consumption.light.lastReading !== null &&
      consumption.light.prevReading !== null;
    waterHasReadings =
      consumption.water.lastReading !== null &&
      consumption.water.prevReading !== null;
  } else if (displaySource) {
    const lightItem = displaySource.items.find(
      (item) =>
        item.description.toLowerCase().includes('electricity') ||
        item.description.toLowerCase().includes('luz'),
    );
    const waterItem = displaySource.items.find(
      (item) =>
        item.description.toLowerCase().includes('water') ||
        item.description.toLowerCase().includes('agua'),
    );
    lightCost = lightItem ? lightItem.amount : 0;
    waterCost = waterItem ? waterItem.amount : 0;
    lightHasReadings = lightCost > 0;
    waterHasReadings = waterCost > 0;
  }

  const lightUnits =
    lightHasReadings && consumption ? consumption.light.consumption : null;
  const waterUnits =
    waterHasReadings && consumption ? consumption.water.consumption : null;
  const lightReadingPair =
    lightHasReadings && consumption
      ? `${consumption.light.prevReading} → ${consumption.light.lastReading}`
      : null;
  const waterReadingPair =
    waterHasReadings && consumption
      ? `${consumption.water.prevReading} → ${consumption.water.lastReading}`
      : null;

  const extraTotal = extraCharges.reduce(
    (sum, ec) => sum + Number(ec.amount),
    0,
  );
  const currentMonthTotal = rentAmount + lightCost + waterCost + extraTotal;
  const carryForwardDetails = displaySource?.carryForwardDetails ?? null;
  const carryForwardBalance = Number(displaySource?.carryForwardBalance ?? 0);
  const total = currentMonthTotal + carryForwardBalance;

  const guaranteeDepositAmt = contract ? Number(contract.guaranteeDeposit) : 0;
  const advanceAmt = contract ? Number(contract.advancePayment) : 0;
  const creditsTotal = advanceAmt + guaranteeDepositAmt;

  const actualDepartureDate = departureDay
    ? `${year}-${String(month).padStart(2, '0')}-${String(Number(departureDay)).padStart(2, '0')}`
    : contract
      ? contract.endDate.slice(0, 10)
      : '';

  const monthAbbr = [
    'Ene',
    'Feb',
    'Mar',
    'Abr',
    'May',
    'Jun',
    'Jul',
    'Ago',
    'Sep',
    'Oct',
    'Nov',
    'Dic',
  ];

  const missingReceiptMonths: Array<{ month: number; year: number }> = (() => {
    if (!contract) return [];
    const start = new Date(contract.startDate);
    let m = start.getMonth() + 1;
    let y = start.getFullYear();
    const seq: Array<{ month: number; year: number }> = [];
    while (y < year || (y === year && m <= month)) {
      seq.push({ month: m, year: y });
      m += 1;
      if (m > 12) {
        m = 1;
        y += 1;
      }
    }
    const have = new Set(receiptMonths.map((r) => `${r.year}-${r.month}`));
    const baselineKey = baselineMonth
      ? `${baselineMonth.year}-${baselineMonth.month}`
      : null;
    return seq.filter(
      (p) =>
        !have.has(`${p.year}-${p.month}`) &&
        `${p.year}-${p.month}` !== baselineKey,
    );
  })();

  const manualExtrasTotal = extraCharges
    .filter((ec) => ec.type !== 'late_fee')
    .reduce((s, ec) => s + Number(ec.amount), 0);
  const lateFeeTotal = extraCharges
    .filter((ec) => ec.type === 'late_fee')
    .reduce((s, ec) => s + Number(ec.amount), 0);
  const balanceSummary = creditsTotal - total;

  const months = [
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
            to="/departments"
            className="text-primary-600 hover:underline text-sm"
          >
            Volver a Departamentos
          </Link>
        </div>
      </div>
    );
  }

  const goToPrevMonth = () => {
    if (month === 1) {
      setMonth(12);
      setYear((y) => y - 1);
    } else {
      setMonth((m) => m - 1);
    }
  };

  const goToNextMonth = () => {
    if (month === 12) {
      setMonth(1);
      setYear((y) => y + 1);
    } else {
      setMonth((m) => m + 1);
    }
  };

  return (
    <div className="animate-fade-in max-w-3xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center gap-4 mb-6">
        <div className="flex items-center gap-3.5 min-w-0 flex-1">
          <Link
            to={`/departments/${departmentId}`}
            className="w-10 h-10 rounded-xl bg-surface-raised border border-border flex items-center justify-center text-on-surface-medium hover:text-on-surface transition-all duration-150 flex-shrink-0"
            title="Volver al departamento"
          >
            <ArrowLeft size={19} />
          </Link>
          <div className="min-w-0 flex-1">
            <h1 className="text-2xl font-bold text-on-surface tracking-tight truncate">
              Facturación — {department.name}
            </h1>
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[13px] text-on-surface-muted mt-0.5">
              {department.property && (
                <Link
                  to={`/properties/${department.property.id}`}
                  className="hover:text-primary-600 dark:hover:text-primary-400 transition-colors"
                >
                  {department.property.name}
                </Link>
              )}
              {contract?.tenant && (
                <>
                  {department.property && (
                    <span className="text-on-surface-ghost">·</span>
                  )}
                  <Link
                    to={`/tenants/${contract.tenant.id}`}
                    className="inline-flex items-center gap-1 hover:text-primary-600 dark:hover:text-primary-400 transition-colors"
                  >
                    <User size={12} />
                    {contract.tenant.name}
                  </Link>
                </>
              )}
            </div>
          </div>
        </div>
        {ledger && (
          <div className="flex items-center gap-2 self-start sm:self-auto flex-shrink-0">
            <div className="px-3.5 py-2 rounded-xl bg-surface border border-border text-right">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-on-surface-muted leading-none">
                Saldo contrato
              </p>
              <p
                className={`text-sm font-bold tabular-nums mt-1 leading-none ${
                  ledger.balance >= 0
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-red-600 dark:text-red-400'
                }`}
              >
                S/ {ledger.balance.toFixed(2)}
              </p>
            </div>
          </div>
        )}
      </div>

      {isTerminated && (
        <div className="mb-5 px-4 py-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200/60 dark:border-red-700/40 text-red-700 dark:text-red-300 text-sm flex items-center gap-2">
          <Ban size={16} />
          <span className="font-semibold">Contrato terminado.</span>
          <span className="text-red-600 dark:text-red-400">
            No se pueden generar nuevos recibos.
          </span>
        </div>
      )}

      {!isTerminated &&
        contract &&
        contract.endDate.slice(0, 10) < new Date().toISOString().slice(0, 10) && (
          <div className="mb-5 px-4 py-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200/60 dark:border-amber-700/40 text-amber-800 dark:text-amber-300 text-sm flex items-center gap-2">
            <AlertTriangle size={16} className="flex-shrink-0" />
            <span>
              <span className="font-semibold">Contrato vencido</span> (fin:{' '}
              {formatDate(contract.endDate)}). Puedes seguir facturando, renovar
              las fechas en Contratos o registrar la terminación abajo.
            </span>
          </div>
        )}

      <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
        <div className="inline-flex items-center gap-1.5 bg-surface border border-border rounded-xl p-1">
          <button
            type="button"
            onClick={goToPrevMonth}
            className="w-8 h-8 inline-flex items-center justify-center rounded-lg text-on-surface-muted hover:text-on-surface hover:bg-surface-raised transition-colors"
            title="Mes anterior"
            aria-label="Mes anterior"
          >
            <ChevronLeft size={16} />
          </button>
          <select
            value={month}
            onChange={(e) => setMonth(Number(e.target.value))}
            className="bg-transparent px-2 py-1 text-sm font-semibold text-on-surface outline-none"
            aria-label="Mes"
          >
            {months.map((m, i) => (
              <option
                key={i}
                value={i + 1}
                className="bg-surface text-on-surface"
              >
                {m}
              </option>
            ))}
          </select>
          <input
            type="number"
            value={year}
            onChange={(e) => setYear(Number(e.target.value))}
            className="w-16 bg-transparent px-1.5 py-1 text-sm font-semibold text-on-surface text-center outline-none tabular-nums"
            aria-label="Año"
          />
          <button
            type="button"
            onClick={goToNextMonth}
            className="w-8 h-8 inline-flex items-center justify-center rounded-lg text-on-surface-muted hover:text-on-surface hover:bg-surface-raised transition-colors"
            title="Mes siguiente"
            aria-label="Mes siguiente"
          >
            <ChevronRight size={16} />
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {contract && !showDeparture && !isTerminated && (
            <button
              type="button"
              onClick={() => {
                setShowDeparture(true);
                if (lastReadingDate) {
                  const d = new Date(lastReadingDate + 'T12:00:00');
                  if (d.getFullYear() === year && d.getMonth() + 1 === month) {
                    setDepartureDay(String(d.getDate()));
                  }
                }
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-xl bg-surface border border-border text-on-surface-medium hover:text-on-surface hover:bg-surface-raised transition-all duration-150"
            >
              <DoorOpen size={14} />
              Salida anticipada
            </button>
          )}
          {contract && (
            <button
              type="button"
              onClick={() => setReportModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-xl bg-surface border border-border text-on-surface-medium hover:text-on-surface hover:bg-surface-raised transition-all duration-150"
            >
              <FileDown size={14} />
              Reporte de pagos
            </button>
          )}
        </div>
      </div>

      {contract && showDeparture && (
        <div className="bg-surface rounded-2xl border border-border p-5 shadow-sm mb-6 space-y-4">
          {!termination && (
            <div className="flex flex-wrap items-center gap-3">
              <label className="text-[13px] font-medium text-on-surface-medium whitespace-nowrap">
                Dia de salida
              </label>
              <input
                type="number"
                min={1}
                max={31}
                value={departureDay}
                onChange={(e) => setDepartureDay(e.target.value)}
                placeholder="ej. 15"
                className={inputCls + ' max-w-[100px]'}
              />
              <span className="text-[12px] text-on-surface-muted">
                Alquiler se cobra solo por días ocupados.
              </span>
              <button
                onClick={handleCancelDeparture}
                className="text-[13px] text-on-surface-faint hover:text-on-surface-medium transition-colors ml-auto"
              >
                Cancelar
              </button>
            </div>
          )}

          <div className="border-t border-border pt-4 grid grid-cols-1 lg:grid-cols-5 gap-4">
            <div className="lg:col-span-3 space-y-3">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-on-surface-muted mb-3">
                Cierre de contrato
              </p>

              {termination ? (
                <div className="space-y-2">
                  <div className="flex items-center gap-2 mb-2">
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-red-100 dark:bg-red-900/40 text-red-700 dark:text-red-300 ring-1 ring-red-200/50 dark:ring-red-700/40">
                      <Ban size={11} />
                      Contrato cerrado
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1.5 text-[13px]">
                    <span className="text-on-surface-medium">
                      Fecha esperada de salida
                    </span>
                    <span className="text-on-surface font-medium">
                      {formatDate(termination.expectedDepartureDate)}
                    </span>
                    <span className="text-on-surface-medium">
                      Fecha real de salida
                    </span>
                    <span className="text-on-surface font-medium">
                      {formatDate(termination.actualDepartureDate)}
                    </span>
                    {termination.apartmentCondition && (
                      <>
                        <span className="text-on-surface-medium">
                          Condicion del apartamento
                        </span>
                        <span className="text-on-surface font-medium">
                          {termination.apartmentCondition}
                        </span>
                      </>
                    )}
                    <span className="text-on-surface-medium">
                      Adelanto aplicado
                    </span>
                    <span className="text-on-surface font-medium">
                      S/ {Number(termination.advanceApplied).toFixed(2)} → cubre
                      ultimo mes
                    </span>
                    <span className="text-on-surface-medium">
                      Deposito de garantia
                    </span>
                    <span className="text-on-surface font-medium">
                      S/ {Number(termination.guaranteeDeposit).toFixed(2)}
                    </span>
                    <span className="text-on-surface-medium">Deduccion</span>
                    <span className="text-on-surface font-medium">
                      S/ {Number(termination.guaranteeDeduction).toFixed(2)}
                    </span>
                    {Number(termination.servicesCost) > 0 && (
                      <>
                        <span className="text-on-surface-medium">
                          Servicios del mes
                        </span>
                        <span className="font-medium text-red-600 dark:text-red-400">
                          − S/ {Number(termination.servicesCost).toFixed(2)}
                        </span>
                      </>
                    )}
                    <span className="text-on-surface-medium font-semibold">
                      A devolver (garantia)
                    </span>
                    <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                      S/ {Number(termination.guaranteeReturn).toFixed(2)}
                    </span>
                    {Number(termination.rentRefund) > 0 && (
                      <>
                        <span className="text-on-surface-medium font-semibold">
                          Devolucion alquiler
                        </span>
                        <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                          S/ {Number(termination.rentRefund).toFixed(2)}
                        </span>
                      </>
                    )}
                  </div>
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-baseline sm:justify-between gap-1">
                    <span className="text-[13px] font-medium text-on-surface-medium">
                      Fecha real de salida
                    </span>
                    <span className="text-[14px] font-semibold text-on-surface">
                      {departureDay
                        ? formatDate(actualDepartureDate, {
                            day: '2-digit',
                            month: 'long',
                            year: 'numeric',
                          })
                        : '— (ingresa Día de salida)'}
                    </span>
                  </div>

                  <div>
                    <label className="block text-[13px] font-medium text-on-surface-medium mb-1.5">
                      Condicion del apartamento
                    </label>
                    <textarea
                      value={apartmentCondition}
                      onChange={(e) => setApartmentCondition(e.target.value)}
                      placeholder="Descripcion del estado del apartamento..."
                      rows={2}
                      className={inputCls + ' resize-none'}
                    />
                  </div>

                  <p className="text-[12px] text-on-surface-muted">
                    Las reparaciones o daños se registran como cargos extras
                    arriba — se descontarán automáticamente de los créditos.
                  </p>

                  <button
                    onClick={handleTerminate}
                    disabled={
                      !departureDay ||
                      missingReceiptMonths.length > 0 ||
                      terminationLoading
                    }
                    className="w-full py-2.5 bg-red-600 hover:bg-red-700 active:bg-red-800 disabled:bg-surface-raised disabled:text-on-surface-faint text-white text-sm font-medium rounded-xl shadow-sm transition-all duration-150 flex items-center justify-center gap-2"
                  >
                    <Ban size={15} />
                    {terminationLoading
                      ? 'Procesando...'
                      : 'Confirmar cierre de contrato'}
                  </button>
                  {missingReceiptMonths.length > 0 && (
                    <p className="text-[12px] text-red-600 dark:text-red-400">
                      Faltan recibos:{' '}
                      {missingReceiptMonths
                        .map((p) => `${monthAbbr[p.month - 1]} ${p.year}`)
                        .join(', ')}
                      . Genera los recibos pendientes antes de cerrar el
                      contrato.
                    </p>
                  )}
                </div>
              )}
            </div>

            {!termination && (
              <div className="lg:col-span-2 space-y-3">
                <div className="bg-emerald-50 dark:bg-emerald-950/30 rounded-xl border border-emerald-200/60 dark:border-emerald-800/40 p-4">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-300 mb-2">
                    Créditos disponibles
                  </p>
                  <div className="space-y-1 text-[13px]">
                    <div className="flex justify-between">
                      <span className="text-on-surface-medium">Adelanto</span>
                      <span className="font-medium text-on-surface">
                        S/ {advanceAmt.toFixed(2)}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-on-surface-medium">Garantía</span>
                      <span className="font-medium text-on-surface">
                        S/ {guaranteeDepositAmt.toFixed(2)}
                      </span>
                    </div>
                    <div className="flex justify-between border-t border-emerald-200/60 dark:border-emerald-800/40 pt-1.5 mt-1.5 font-semibold">
                      <span className="text-emerald-700 dark:text-emerald-300">
                        Total créditos
                      </span>
                      <span className="text-emerald-700 dark:text-emerald-300">
                        S/ {creditsTotal.toFixed(2)}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="bg-red-50 dark:bg-red-950/30 rounded-xl border border-red-200/60 dark:border-red-800/40 p-4">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-red-700 dark:text-red-300 mb-2">
                    Total facturado del mes
                  </p>
                  <div className="space-y-1 text-[13px]">
                    <div className="flex justify-between">
                      <span className="text-on-surface-medium">
                        Alquiler{departureDay ? ' (prorr.)' : ''}
                      </span>
                      <span className="font-medium text-on-surface">
                        S/ {rentAmount.toFixed(2)}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-on-surface-medium">Luz</span>
                      <span className="font-medium text-on-surface">
                        S/ {lightCost.toFixed(2)}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-on-surface-medium">Agua</span>
                      <span className="font-medium text-on-surface">
                        S/ {waterCost.toFixed(2)}
                      </span>
                    </div>
                    {manualExtrasTotal > 0 && (
                      <div className="flex justify-between">
                        <span className="text-on-surface-medium">
                          Extras / reparaciones
                        </span>
                        <span className="font-medium text-on-surface">
                          S/ {manualExtrasTotal.toFixed(2)}
                        </span>
                      </div>
                    )}
                    {lateFeeTotal > 0 && (
                      <div className="flex justify-between">
                        <span className="text-on-surface-medium">Mora</span>
                        <span className="font-medium text-on-surface">
                          S/ {lateFeeTotal.toFixed(2)}
                        </span>
                      </div>
                    )}
                    <div className="flex justify-between border-t border-red-200/60 dark:border-red-800/40 pt-1.5 mt-1.5 font-semibold">
                      <span className="text-red-700 dark:text-red-300">
                        Total facturado
                      </span>
                      <span className="text-red-700 dark:text-red-300">
                        S/ {total.toFixed(2)}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="bg-surface-alt rounded-xl border border-border p-4">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-on-surface-muted mb-2">
                    Resumen
                  </p>
                  <div className="space-y-1 text-[13px]">
                    <div className="flex justify-between">
                      <span className="text-on-surface-medium">Créditos</span>
                      <span className="font-medium text-emerald-600 dark:text-emerald-400">
                        + S/ {creditsTotal.toFixed(2)}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-on-surface-medium">Facturado</span>
                      <span className="font-medium text-red-600 dark:text-red-400">
                        − S/ {total.toFixed(2)}
                      </span>
                    </div>
                    <div className="border-t border-border pt-2 mt-1">
                      {balanceSummary > 0 ? (
                        <div className="flex justify-between font-bold">
                          <span className="text-on-surface">
                            A devolver al inquilino
                          </span>
                          <span className="text-emerald-600 dark:text-emerald-400">
                            S/ {balanceSummary.toFixed(2)}
                          </span>
                        </div>
                      ) : balanceSummary < 0 ? (
                        <div className="flex justify-between font-bold">
                          <span className="text-on-surface">
                            Saldo a cobrar al inquilino
                          </span>
                          <span className="text-red-600 dark:text-red-400">
                            S/ {Math.abs(balanceSummary).toFixed(2)}
                          </span>
                        </div>
                      ) : (
                        <div className="flex justify-between font-bold">
                          <span className="text-on-surface">Balance</span>
                          <span className="text-on-surface">S/ 0.00</span>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {!contract && (
        <div className="mb-6 px-4 py-3 rounded-xl bg-status-warning-bg border border-status-warning-border text-status-warning-text text-sm flex items-center gap-2">
          <AlertTriangle size={16} />
          No hay contrato activo para este departamento.
        </div>
      )}

      {contract && missingMeterTypes.length > 0 && (
        <div className="mb-6 px-4 py-3 rounded-xl bg-status-warning-bg border border-status-warning-border text-status-warning-text text-sm flex items-center gap-2">
          <AlertTriangle size={16} />
          <span>
            Faltan lecturas para este periodo (
            {missingMeterTypes
              .map((t) => (t === 'light' ? 'luz' : t === 'water' ? 'agua' : t))
              .join(', ')}
            ). Registra la lectura antes de generar el recibo.
          </span>
        </div>
      )}
      {contract &&
        missingMeterTypes.length === 0 &&
        (!lightHasReadings || !waterHasReadings) && (
          <div className="mb-6 px-4 py-3 rounded-xl bg-status-warning-bg border border-status-warning-border text-status-warning-text text-sm flex items-center gap-2">
            <AlertTriangle size={16} />
            Pendiente de lecturas previas — algunos servicios aún no muestran
            consumo (falta lectura base).
          </div>
        )}

      {contract && (
        <div className="bg-surface rounded-2xl border border-border p-5 shadow-sm mb-5">
          <div className="flex items-center justify-between gap-3 mb-4">
            <h2 className="text-base font-semibold text-on-surface-strong">
              Resumen de Facturación · {months[month - 1]} {year}
            </h2>
            {receipt ? (
              <span
                className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold ${receiptStatusClass[receipt.status]}`}
              >
                {receiptStatusLabel[receipt.status]}
              </span>
            ) : (
              <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-surface-raised text-on-surface-muted ring-1 ring-border">
                Sin emitir
              </span>
            )}
          </div>

          <div className="divide-y divide-border-light">
            <div className="flex items-center justify-between py-2.5 text-sm">
              <span className="inline-flex items-center gap-2 text-on-surface-medium">
                <Home size={14} className="text-on-surface-faint" />
                Alquiler{showDeparture && departureDay ? ' (prorrateado)' : ''}
              </span>
              <span className="font-medium text-on-surface tabular-nums">
                S/ {rentAmount.toFixed(2)}
              </span>
            </div>

            <div className="flex items-center justify-between py-2.5 text-sm">
              <span className="inline-flex items-center gap-2 text-on-surface-medium">
                <Zap size={14} className="text-amber-500" />
                <span>
                  Luz {lightUnits !== null ? `(${lightUnits} u)` : ''}
                  {lightReadingPair && (
                    <span className="text-xs text-on-surface-muted ml-1.5 font-mono">
                      [{lightReadingPair}]
                    </span>
                  )}
                </span>
              </span>
              {lightHasReadings ? (
                <span className="font-medium text-on-surface tabular-nums">
                  S/ {lightCost.toFixed(2)}
                </span>
              ) : (
                <span className="text-amber-600 dark:text-amber-400 text-xs font-medium">
                  Pendiente
                </span>
              )}
            </div>

            <div className="flex items-center justify-between py-2.5 text-sm">
              <span className="inline-flex items-center gap-2 text-on-surface-medium">
                <Droplets size={14} className="text-blue-500" />
                <span>
                  Agua {waterUnits !== null ? `(${waterUnits} u)` : ''}
                  {waterReadingPair && (
                    <span className="text-xs text-on-surface-muted ml-1.5 font-mono">
                      [{waterReadingPair}]
                    </span>
                  )}
                </span>
              </span>
              {waterHasReadings ? (
                <span className="font-medium text-on-surface tabular-nums">
                  S/ {waterCost.toFixed(2)}
                </span>
              ) : (
                <span className="text-amber-600 dark:text-amber-400 text-xs font-medium">
                  Pendiente
                </span>
              )}
            </div>

            {extraCharges.map((ec) => (
              <div
                key={ec.id}
                className="flex items-center justify-between py-2.5 text-sm"
              >
                <span className="text-on-surface-medium flex items-center gap-1.5">
                  Otros: {ec.description}
                  {ec.type === 'late_fee' && (
                    <span className="inline-flex px-1.5 py-0.5 rounded text-[10px] font-semibold bg-amber-100 dark:bg-amber-900/40 text-amber-700 dark:text-amber-300 ring-1 ring-amber-200/50 dark:ring-amber-700/40">
                      MORA
                    </span>
                  )}
                </span>
                <div className="flex items-center gap-2">
                  <span className="font-medium text-on-surface tabular-nums">
                    S/ {Number(ec.amount).toFixed(2)}
                  </span>
                  {ec.type !== 'late_fee' && (
                    <button
                      onClick={() => handleDeleteCharge(ec.id)}
                      className="text-red-400 hover:text-red-600 dark:hover:text-red-400 transition-colors"
                      title="Eliminar cargo"
                    >
                      <Trash2 size={14} />
                    </button>
                  )}
                </div>
              </div>
            ))}

            {carryForwardDetails && carryForwardDetails.length > 0 && (
              <div className="py-2.5 space-y-1.5">
                {carryForwardDetails.map((cf, i) => (
                  <div
                    key={`${cf.period}-${i}`}
                    className="flex justify-between text-sm"
                  >
                    <span className="text-amber-600 dark:text-amber-400">
                      Saldo pendiente de {cf.period}
                    </span>
                    <span className="font-medium text-amber-600 dark:text-amber-400 tabular-nums">
                      S/ {Number(cf.balance).toFixed(2)}
                    </span>
                  </div>
                ))}
                <div className="flex justify-between text-xs text-on-surface-muted pt-0.5">
                  <span>Subtotal mes</span>
                  <span className="tabular-nums">
                    S/ {currentMonthTotal.toFixed(2)}
                  </span>
                </div>
              </div>
            )}

            <div className="pt-3 mt-1">
              <div className="flex items-baseline justify-between">
                <span className="text-sm font-bold text-on-surface">
                  {carryForwardBalance > 0 ? 'Total a pagar' : 'Total'}
                </span>
                <span className="text-lg font-bold text-on-surface tabular-nums">
                  S/ {total.toFixed(2)}
                </span>
              </div>
            </div>
          </div>
        </div>
      )}

      {contract && !isTerminated && (
        <div className="bg-surface rounded-2xl border border-border p-5 shadow-sm mb-5">
          <h3 className="text-sm font-semibold text-on-surface-strong mb-3 flex items-center gap-2">
            <Plus size={16} className="text-primary-600 dark:text-primary-400" />
            {showDeparture
              ? 'Agregar Cargo Extra o Reparación'
              : 'Agregar Cargo Extra'}
          </h3>
          <form
            onSubmit={handleAddCharge}
            className="grid grid-cols-1 sm:grid-cols-[1fr_140px_auto] gap-3 items-end"
          >
            <div className="min-w-0">
              <label className="block text-xs font-medium text-on-surface-muted mb-1.5">
                Descripción
              </label>
              <input
                type="text"
                value={chargeDesc}
                onChange={(e) => setChargeDesc(e.target.value)}
                placeholder={
                  showDeparture
                    ? 'TV Cable, Limpieza, Reparación, Pintura...'
                    : 'TV Cable, Estacionamiento, Limpieza...'
                }
                required
                className={inputCls}
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-on-surface-muted mb-1.5">
                Monto (S/)
              </label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                value={chargeAmount}
                onChange={(e) => setChargeAmount(e.target.value)}
                placeholder="50.00"
                required
                className={`${inputCls} tabular-nums`}
              />
            </div>
            <button
              type="submit"
              disabled={submitting}
              className="px-5 py-2.5 bg-primary-600 hover:bg-primary-700 active:bg-primary-800 disabled:bg-surface-raised disabled:text-on-surface-faint text-white text-sm font-semibold rounded-xl shadow-sm shadow-primary-600/20 transition-all duration-150 whitespace-nowrap cursor-pointer"
            >
              {submitting ? 'Guardando...' : 'Agregar'}
            </button>
          </form>
        </div>
      )}

      {contract && !isTerminated && (
        <div className="bg-surface rounded-2xl border border-border p-5 shadow-sm">
          {receipt ? (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-start gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-primary-50 dark:bg-primary-950/50 ring-1 ring-primary-200/60 dark:ring-primary-700/40 flex items-center justify-center flex-shrink-0">
                  <FileText
                    size={18}
                    className="text-primary-600 dark:text-primary-400"
                  />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-sm font-semibold text-on-surface">
                      Recibo — {months[month - 1]} {year}
                    </span>
                    <span
                      className={`inline-flex px-2 py-0.5 rounded-full text-[11px] font-semibold ${receiptStatusClass[receipt.status]}`}
                    >
                      {receiptStatusLabel[receipt.status]}
                    </span>
                  </div>
                  <p className="text-xs text-on-surface-muted mt-0.5 tabular-nums">
                    Total: S/{' '}
                    {(
                      Number(receipt.totalDue) +
                      Number(receipt.carryForwardBalance ?? 0)
                    ).toFixed(2)}
                    {Number(receipt.carryForwardBalance ?? 0) > 0 && (
                      <span className="ml-1 text-amber-600 dark:text-amber-400">
                        (incl. S/ {Number(receipt.carryForwardBalance).toFixed(2)}{' '}
                        de meses anteriores)
                      </span>
                    )}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 flex-shrink-0">
                <button
                  type="button"
                  onClick={() => setReceiptModal(true)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-xl bg-surface-raised hover:bg-surface-alt text-on-surface border border-border transition-all duration-150 cursor-pointer"
                >
                  <Eye size={14} />
                  Ver recibo
                </button>
                {receipt.status !== 'paid' && (
                  <button
                    type="button"
                    onClick={openPaymentModal}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm shadow-emerald-600/20 transition-all duration-150 cursor-pointer"
                  >
                    <Wallet size={14} />
                    Registrar pago
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleGenerateReceipt}
                  disabled={
                    receiptLoading ||
                    receipt.status === 'paid' ||
                    missingMeterTypes.length > 0
                  }
                  title={
                    receipt.status === 'paid'
                      ? 'Recibo pagado — no se puede regenerar'
                      : missingMeterTypes.length > 0
                        ? 'Registra las lecturas pendientes antes de regenerar el recibo'
                        : 'Recalcular recibo con los datos actuales'
                  }
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-xl bg-primary-600 hover:bg-primary-700 disabled:bg-surface-raised disabled:text-on-surface-faint disabled:cursor-not-allowed text-white shadow-sm shadow-primary-600/20 transition-all duration-150 cursor-pointer"
                >
                  <RefreshCw
                    size={13}
                    className={receiptLoading ? 'animate-spin' : ''}
                  />
                  {receiptLoading ? 'Generando...' : 'Regenerar'}
                </button>
              </div>
            </div>
          ) : (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <p className="text-sm font-semibold text-on-surface">
                  Emitir recibo de {months[month - 1]} {year}
                </p>
                <p className="text-xs text-on-surface-muted mt-0.5">
                  Aún no existe un recibo generado para este periodo.
                </p>
              </div>
              <button
                type="button"
                onClick={handleGenerateReceipt}
                disabled={receiptLoading || missingMeterTypes.length > 0}
                title={
                  missingMeterTypes.length > 0
                    ? 'Registra las lecturas pendientes antes de generar el recibo'
                    : undefined
                }
                className="inline-flex items-center justify-center gap-2 px-5 py-2.5 bg-primary-600 hover:bg-primary-700 active:bg-primary-800 disabled:bg-surface-raised disabled:text-on-surface-faint disabled:cursor-not-allowed text-white text-sm font-semibold rounded-xl shadow-sm shadow-primary-600/20 transition-all duration-150 cursor-pointer"
              >
                <FileText size={16} />
                {receiptLoading ? 'Generando...' : 'Generar Recibo'}
              </button>
            </div>
          )}
        </div>
      )}

      <Modal
        isOpen={receiptModal}
        onClose={() => setReceiptModal(false)}
        title={`Recibo — ${months[month - 1]} ${year}`}
      >
        {receipt && (
          <div className="space-y-3 animate-fade-in">
            <div className="text-sm font-semibold text-on-surface">
              Periodo: {receipt.period}
            </div>
            <div className="text-[13px] text-on-surface-medium">
              {receipt.tenantName} — {receipt.departmentName}
            </div>
            {receipt.tenantDocumentId && (
              <div className="text-[12px] text-on-surface-muted">
                DNI: {receipt.tenantDocumentId}
              </div>
            )}
            <div className="text-[13px] text-on-surface-muted">
              {receipt.propertyAddress}
            </div>
            <div>
              <span
                className={`inline-flex px-2.5 py-1 rounded-full text-xs font-semibold ${receiptStatusClass[receipt.status]}`}
              >
                {receiptStatusLabel[receipt.status]}
              </span>
              {receipt.status === 'paid' && receipt.paidAt && (
                <p className="text-[11px] text-on-surface-muted mt-1.5">
                  Pagado el{' '}
                  {formatDate(receipt.paidAt, {
                    day: 'numeric',
                    month: 'long',
                    year: 'numeric',
                  })}
                  {receipt.paidBy ? ` por ${receipt.paidBy.slice(0, 8)}` : ''}
                </p>
              )}
            </div>

            {receipt.items.length > 0 && (
              <div className="space-y-1 pt-2">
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

            {receipt.carryForwardDetails &&
              receipt.carryForwardDetails.length > 0 && (
                <div className="space-y-1.5 pt-2 border-t border-border">
                  <p className="text-[12px] font-semibold text-on-surface-medium pt-2 uppercase tracking-wider">
                    Saldo anterior (Deuda pendiente)
                  </p>
                  {receipt.carryForwardDetails.map((item, i) => (
                    <div key={i} className="flex justify-between text-[13px]">
                      <span className="text-on-surface-medium">
                        Saldo pendiente · {item.period}
                      </span>
                      <span className="font-medium text-red-600 dark:text-red-400">
                        S/ {item.balance.toFixed(2)}
                      </span>
                    </div>
                  ))}
                </div>
              )}

            {linkedPayments.length > 0 && (
              <div className="space-y-1 pt-2 border-t border-border">
                <p className="text-[12px] font-semibold text-on-surface-medium pt-2">
                  Pagos registrados
                </p>
                {linkedPayments.map((p) => (
                  <div key={p.id} className="flex justify-between text-[13px]">
                    <span className="text-on-surface-medium">
                      {formatDate(p.date, {
                        day: '2-digit',
                        month: 'short',
                      })}{' '}
                      · {paymentMethodLabels[p.method]}
                      {p.reference ? ` · ${p.reference}` : ''}
                    </span>
                    <span
                      className={
                        Number(p.amount) < 0
                          ? 'font-medium text-rose-600 dark:text-rose-400'
                          : 'font-medium text-emerald-600 dark:text-emerald-400'
                      }
                    >
                      S/ {Number(p.amount).toFixed(2)}
                    </span>
                  </div>
                ))}
              </div>
            )}

            <div className="bg-surface-alt rounded-xl ring-1 ring-border-ring p-4 space-y-1">
              <div className="flex justify-between text-sm">
                <span className="text-on-surface-medium">Total mes actual</span>
                <span className="font-semibold">
                  S/ {receipt.totalDue.toFixed(2)}
                </span>
              </div>
              {receipt.carryForwardBalance > 0 && (
                <div className="flex justify-between text-sm">
                  <span className="text-on-surface-medium">Saldo anterior</span>
                  <span className="font-medium text-red-600 dark:text-red-400">
                    S/ {receipt.carryForwardBalance.toFixed(2)}
                  </span>
                </div>
              )}
              <div className="flex justify-between text-sm">
                <span className="text-on-surface-medium">Pagos realizados</span>
                <span className="font-medium text-emerald-600 dark:text-emerald-400">
                  S/ {receipt.totalPayments.toFixed(2)}
                </span>
              </div>
              <div className="flex justify-between text-sm font-bold pt-1 border-t border-border/50 mt-1">
                <span>TOTAL DEUDA</span>
                <span
                  className={
                    receipt.balance - receipt.carryForwardBalance >= 0
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-red-600 dark:text-red-400'
                  }
                >
                  S/{' '}
                  {Math.abs(
                    receipt.balance - receipt.carryForwardBalance,
                  ).toFixed(2)}
                </span>
              </div>
            </div>

            <div className="flex flex-wrap gap-2 pt-2">
              {receipt.status === 'unpaid' && receipt.id && (
                <button
                  onClick={openPaymentModal}
                  className="flex-1 min-w-[140px] px-3 py-2.5 bg-blue-600 hover:bg-blue-700 active:bg-blue-800 text-white text-sm font-medium rounded-xl shadow-sm transition-all duration-150 flex items-center justify-center gap-2"
                >
                  <Wallet size={16} />
                  Registrar Pago
                </button>
              )}

              {receipt.id &&
                (receipt.pdfStatus === 'ready' ? (
                  <button
                    onClick={handleDownloadPdf}
                    className="flex-1 px-3 py-2.5 border border-blue-600 dark:border-blue-500/60 text-blue-700 dark:text-blue-300 bg-transparent hover:bg-blue-50 dark:hover:bg-blue-900/20 text-sm font-medium rounded-xl transition-all duration-150 flex items-center justify-center gap-2"
                  >
                    <FileText size={16} />
                    Descargar PDF
                  </button>
                ) : (
                  <button
                    onClick={handleGeneratePdf}
                    disabled={
                      pdfLoading ||
                      receipt.pdfStatus === 'queued' ||
                      receipt.pdfStatus === 'rendering'
                    }
                    className="flex-1 px-3 py-2.5 border border-blue-600 dark:border-blue-500/60 text-blue-700 dark:text-blue-300 bg-transparent hover:bg-blue-50 dark:hover:bg-blue-900/20 disabled:border-border disabled:text-on-surface-faint disabled:bg-transparent text-sm font-medium rounded-xl transition-all duration-150 flex items-center justify-center gap-2"
                  >
                    <FileText size={16} />
                    {pdfLoading ||
                    receipt.pdfStatus === 'queued' ||
                    receipt.pdfStatus === 'rendering'
                      ? 'Generando PDF...'
                      : receipt.pdfStatus === 'failed'
                        ? 'Reintentar PDF'
                        : 'Generar PDF'}
                  </button>
                ))}

              <button
                onClick={handleSendWhatsApp}
                className="flex-1 px-3 py-2.5 border border-green-600 dark:border-green-500/60 text-green-700 dark:text-green-300 bg-transparent hover:bg-green-50 dark:hover:bg-green-900/20 text-sm font-medium rounded-xl transition-all duration-150 flex items-center justify-center gap-2"
              >
                <Send size={16} />
                Enviar por WhatsApp
              </button>
            </div>

            {receipt.pdfGeneratedAt && receipt.pdfStatus === 'ready' && (
              <p className="text-[11px] text-on-surface-muted mt-2">
                Generado el{' '}
                {new Date(receipt.pdfGeneratedAt).toLocaleString('es-PE', {
                  day: 'numeric',
                  month: 'long',
                  year: 'numeric',
                  hour: '2-digit',
                  minute: '2-digit',
                })}
              </p>
            )}
            {receipt.pdfStatus === 'failed' && receipt.pdfError && (
              <p className="text-[11px] text-red-600 dark:text-red-400 mt-2">
                Error: {receipt.pdfError}
              </p>
            )}
            {pdfTimedOut && (
              <p className="text-[11px] text-amber-600 dark:text-amber-400 mt-2">
                Tiempo agotado, intenta de nuevo.
              </p>
            )}
          </div>
        )}
      </Modal>

      <Modal
        isOpen={paymentModalOpen}
        onClose={() => setPaymentModalOpen(false)}
        title="Registrar Pago"
      >
        <form onSubmit={handleSubmitPayment} className="space-y-4">
          {ledger && (
            <div className="px-3 py-2 rounded-lg bg-blue-50 dark:bg-blue-950/30 border border-blue-200/60 dark:border-blue-700/40 text-[13px]">
              <span className="text-blue-700 dark:text-blue-300 font-medium">
                Saldo del contrato: S/{' '}
                <span
                  className={
                    ledger.balance >= 0
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-red-600 dark:text-red-400'
                  }
                >
                  {ledger.balance.toFixed(2)}
                </span>
              </span>
              {ledger.creditRemaining > 0 && (
                <span className="text-blue-600 dark:text-blue-400 ml-2">
                  (crédito: S/ {ledger.creditRemaining.toFixed(2)})
                </span>
              )}
            </div>
          )}
          {ledger && receipt?.id && (
            <div className="mt-1.5 px-3 py-2 rounded-lg bg-emerald-50/50 dark:bg-emerald-950/20 border border-emerald-200/40 dark:border-emerald-700/30 text-[12px] animate-fade-in">
              {(() => {
                const snap = ledger.receipts.find((lr) => lr.id === receipt.id);
                if (snap && snap.appliedCredit > 0) {
                  return (
                    <div className="flex justify-between items-center text-emerald-700 dark:text-emerald-300">
                      <span>
                        Total del recibo: S/ {snap.totalDue.toFixed(2)}
                      </span>
                      <span className="font-medium">
                        − S/ {snap.appliedCredit.toFixed(2)} crédito
                      </span>
                    </div>
                  );
                }
                return null;
              })()}
            </div>
          )}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[13px] font-medium text-on-surface-medium mb-1.5">
                Monto
              </label>
              <input
                type="number"
                step="0.01"
                value={paymentAmount}
                onChange={(e) => setPaymentAmount(e.target.value)}
                placeholder="0.00"
                required
                className={inputCls}
              />
            </div>
            <div>
              <label className="block text-[13px] font-medium text-on-surface-medium mb-1.5">
                Fecha
              </label>
              <input
                type="date"
                value={paymentDate}
                onChange={(e) => setPaymentDate(e.target.value)}
                max={new Date().toISOString().slice(0, 10)}
                required
                className={inputCls}
              />
            </div>
          </div>
          <div>
            <label className="block text-[13px] font-medium text-on-surface-medium mb-1.5">
              Metodo
            </label>
            <Dropdown
              value={paymentMethod}
              onChange={(v) => setPaymentMethod(v as LinkedPayment['method'])}
              options={(
                Object.entries(paymentMethodLabels) as Array<
                  [LinkedPayment['method'], string]
                >
              ).map(([k, v]) => ({ value: k, label: v }))}
            />
          </div>
          <div>
            <label className="block text-[13px] font-medium text-on-surface-medium mb-1.5">
              Referencia (opcional)
            </label>
            <input
              type="text"
              value={paymentReference}
              onChange={(e) => setPaymentReference(e.target.value)}
              placeholder="N° voucher / operación"
              maxLength={128}
              className={inputCls}
            />
          </div>
          <div>
            <label className="block text-[13px] font-medium text-on-surface-medium mb-1.5">
              Descripcion (opcional)
            </label>
            <input
              type="text"
              value={paymentDescription}
              onChange={(e) => setPaymentDescription(e.target.value)}
              className={inputCls}
            />
          </div>
          <button type="submit" disabled={paymentSubmitting} className={btnCls}>
            {paymentSubmitting ? 'Guardando...' : 'Registrar Pago'}
          </button>
        </form>
      </Modal>

      {contract && (
        <PaymentReportModal
          isOpen={reportModalOpen}
          onClose={() => setReportModalOpen(false)}
          contracts={[
            {
              id: contract.id,
              tenant: contract.tenant,
              department: contract.department,
            },
          ]}
          lockedContractId={contract.id}
        />
      )}
    </div>
  );
}
