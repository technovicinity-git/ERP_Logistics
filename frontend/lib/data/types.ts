import type {
  CodStatus,
  Disposition,
  NdrReason,
  OrderStatus,
  RmaGrade,
  RmaStatus,
  ShipmentStatus,
  StopStatus,
} from "@/lib/domain/state-machines";
import type { AuditQueue } from "@/lib/domain/finance";
import type { FreightMode } from "@/lib/domain/rating";

/** Entity shapes mirror the /api/v1/ DRF serializers (SRS §5.1, §6.3). Money = decimal string. */

export type TempClass = "AMBIENT" | "CHILLED" | "FROZEN" | "HAZMAT" | "QUARANTINE" | "RETURNS" | "STAGING" | "CROSS_DOCK";
export type Abc = "A" | "B" | "C";

export type Region = { id: string; name: string };
export type Warehouse = { id: string; code: string; name: string; city: string; regionId: string; lat: number; lng: number; branchId: string };
export type Zone = { id: string; warehouseId: string; code: string; tempClass: TempClass };
export type Bin = {
  id: string;
  warehouseId: string;
  zoneId: string;
  code: string;
  tempClass: TempClass;
  capacityKg: number;
  capacityM3: number;
  usedKg: number;
  usedM3: number;
  pickSeq: number;
};
export type Merchant = { id: string; name: string; codFeePct: string; creditLimit: string; walletBalance: string; minShelfLifeDays: number; slaCutoff: string; maxAttempts: number };
export type Sku = {
  id: string;
  code: string;
  name: string;
  gtin: string;
  merchantId: string;
  abc: Abc;
  tempClass: TempClass;
  unitCost: string;
  unitPrice: string;
  hazmat: boolean;
  perishable: boolean;
  weightKg: number;
};
export type LotStatus = "RELEASED" | "QUARANTINE" | "DAMAGED";
export type Lot = { id: string; skuId: string; lotNo: string; expiry: string | null; receivedAt: string; status: LotStatus };
export type StockBalance = {
  id: string;
  warehouseId: string;
  binId: string;
  skuId: string;
  lotId: string;
  qtyOnHand: number;
  qtyAllocated: number;
};
export type LedgerType = "RECEIPT" | "PUTAWAY" | "PICK" | "SHIP" | "ADJUSTMENT" | "RETURN" | "QUARANTINE" | "TRANSFER";
export type LedgerEntry = {
  id: string;
  txnId: string;
  postedAt: string;
  type: LedgerType;
  warehouseId: string;
  skuId: string;
  lotId: string;
  debitAccount: string;
  creditAccount: string;
  qty: number;
  actor: string;
  reference: string;
};

export type Consignee = {
  name: string;
  phone: string;
  line1: string;
  city: string;
  postcode: string;
  lat: number | null;
  lng: number | null;
  geocodeConfidence: number;
};
export type OrderLine = { skuId: string; qty: number; unitPrice: string; lotId?: string };
export type OrderChannel = "PORTAL" | "API" | "CSV" | "EDI_940";
export type Order = {
  id: string;
  number: string;
  merchantId: string;
  channel: OrderChannel;
  status: OrderStatus;
  createdAt: string;
  updatedAt: string;
  consignee: Consignee;
  warehouseId: string | null;
  lines: OrderLine[];
  total: string;
  prepaid: string;
  paymentMode: "COD" | "PREPAID";
  codAmountExpected: string;
  codLocked: boolean;
  serviceTier: "STANDARD" | "EXPRESS" | "SAME_DAY";
  riskScore: number;
  riskFlags: string[];
  holdReason?: string;
  addressException: boolean;
  idempotencyKey: string;
  shipmentId?: string;
  waveId?: string;
  splitFrom?: string;
  history: { at: string; status: OrderStatus; actor: string; note?: string }[];
};

export type PickMethod = "WAVE" | "BATCH" | "ZONE" | "CLUSTER";
export type Wave = {
  id: string;
  number: string;
  warehouseId: string;
  method: PickMethod;
  status: "PLANNED" | "RELEASED" | "PICKING" | "COMPLETE";
  orderIds: string[];
  carrierCutoff: string;
  tasksTotal: number;
  tasksDone: number;
  hazmatConflict: boolean;
  createdAt: string;
};
export type PickTask = {
  id: string;
  waveId: string;
  orderId: string;
  binId: string;
  skuId: string;
  lotId: string;
  qty: number;
  seq: number;
  status: "OPEN" | "PICKED" | "SHORT";
};

export type CycleCount = {
  id: string;
  warehouseId: string;
  binId: string;
  skuId: string;
  lotId: string;
  abc: Abc;
  status: "SCHEDULED" | "RECOUNT" | "PENDING_APPROVAL" | "POSTED" | "MATCHED";
  systemQty: number;
  countedQty: number | null;
  recountQty: number | null;
  countedBy: string | null;
  approvedBy: string | null;
  scheduledFor: string;
};

export type HandlingUnit = {
  sscc: string;
  type: "PALLET" | "CARTON";
  parentSscc: string | null;
  orderId: string | null;
  warehouseId: string;
  createdAt: string;
  weightKg: number;
  dims: { l: number; w: number; h: number };
};

export type Carrier = {
  id: string;
  name: string;
  scac: string;
  modes: string[];
  otif: number;
  hazmatCertified: boolean;
  coldChainCertified: boolean;
  transitDays: number;
};

export type LegType = "PICKUP" | "LINEHAUL" | "CROSS_DOCK_TRANSFER" | "AIR_MAIN_CARRIAGE" | "OCEAN_MAIN_CARRIAGE" | "LAST_MILE";
export type TransportLeg = {
  seq: number;
  type: LegType;
  carrierId: string;
  mode: string;
  reference: string;
  from: string;
  to: string;
  plannedEta: string;
  actualEta: string | null;
  status: "PLANNED" | "IN_TRANSIT" | "COMPLETED" | "DELAYED";
};
export type Tender = {
  id: string;
  shipmentId: string;
  carrierId: string;
  rank: number;
  sentAt: string;
  respondBy: string;
  status: "PENDING" | "ACCEPTED" | "REJECTED" | "TIMEOUT" | "QUEUED";
  ediRef: string;
  quotedCost: string;
};
export type Milestone = { at: string; code: string; carrierCode: string; location: string };
export type Shipment = {
  id: string;
  number: string;
  trackingCode: string;
  orderIds: string[];
  merchantId: string;
  status: ShipmentStatus;
  mode: string;
  carrierId: string | null;
  vehicleId: string | null;
  incoterm: string;
  origin: string;
  destination: string;
  plannedEta: string;
  predictedEta: string;
  weightKg: number;
  hazmat: boolean;
  legs: TransportLeg[];
  milestones: Milestone[];
  buyCost: string;
  sellPrice: string;
};
export type DockAppointment = {
  id: string;
  warehouseId: string;
  door: string;
  direction: "INBOUND" | "OUTBOUND";
  carrierId: string;
  trailer: string;
  slotStart: string;
  slotEnd: string;
  gateIn: string | null;
  gateOut: string | null;
  yardSlot: string | null;
  status: "BOOKED" | "AT_GATE" | "AT_DOOR" | "DEPARTED" | "NO_SHOW";
};
export type VrpJob = {
  id: string;
  branchId: string;
  createdAt: string;
  status: "QUEUED" | "SOLVING" | "SOLVED" | "FAILED";
  stops: number;
  vehicles: number;
  solveSeconds: number | null;
  droppedStops: number;
  distanceKm: number | null;
  volumeCapPct: number;
  stage2Flags: number;
  engine: "VALHALLA" | "OSRM";
};

export type Epod = {
  signedBy: string;
  signatureDataUrl: string | null;
  photos: number;
  otpVerified: boolean;
  tempC: number | null;
  lat: number;
  lng: number;
  distanceM: number;
  geofenceOverride: string | null;
  deviceAt: string;
  serverAt: string;
  deliveredQty: number;
  rejectedQty: number;
  rejectionReason: string | null;
};
export type Stop = {
  id: string;
  routeId: string;
  seq: number;
  orderId: string;
  consigneeName: string;
  address: string;
  lat: number;
  lng: number;
  windowStart: string;
  windowEnd: string;
  status: StopStatus;
  codAmount: string;
  attempts: number;
  instructions: string;
  evidenceRules: ("SIGNATURE" | "PHOTO" | "OTP" | "TEMP")[];
  epod: Epod | null;
  ndrId: string | null;
  codCollected: string | null;
};
export type Route = {
  id: string;
  code: string;
  driverId: string;
  vehicleId: string;
  hubId: string;
  branchId: string;
  date: string;
  status: "PLANNED" | "LOADING" | "OUT" | "CLOSED";
  stopIds: string[];
  delayedMin: number;
};
export type NdrStatus = "OPEN" | "OUTREACH_SENT" | "CONSIGNEE_RESPONDED" | "RESCHEDULED" | "ESCALATED" | "RTO_INITIATED";
export type Ndr = {
  id: string;
  stopId: string;
  orderId: string;
  reason: NdrReason;
  loggedAt: string;
  attempts: number;
  status: NdrStatus;
  outreach: { channel: "WHATSAPP" | "SMS" | "EMAIL" | "IVR"; at: string; status: "SENT" | "DELIVERED" | "READ" | "FAILED" }[];
  rescueToken: string;
  codValue: string;
  highRisk: boolean;
  rescheduledFor: string | null;
  notes: string[];
};
export type Driver = {
  id: string;
  name: string;
  phone: string;
  hubId: string;
  branchId: string;
  hosRemainingMin: number;
  floatCap: string;
  cashInHand: string;
  falseNdrRatio: number;
  shortCollectRatio: number;
};
export type Hub = { id: string; name: string; branchId: string };

export type VehicleStatus = "AVAILABLE" | "ON_ROUTE" | "INTERLOCKED" | "MAINTENANCE";
export type Vehicle = {
  id: string;
  plate: string;
  vin: string;
  vehicleClass: string;
  payloadKg: number;
  tareKg: number;
  cargoDims: { l: number; w: number; h: number };
  hazmatEligible: boolean;
  reefer: boolean;
  setpointC: number | null;
  insuranceExpiry: string;
  fitnessExpiry: string;
  deviceId: string;
  branchId: string;
  status: VehicleStatus;
  odometerKm: number;
  engineHours: number;
  lat: number;
  lng: number;
  speedKph: number;
  heading: number;
  tempC: number | null;
  fuelPct: number;
  lastPingAt: string;
  driverId: string | null;
};
export type DvirDefect = { item: string; severity: "CRITICAL" | "MINOR"; note: string };
export type Dvir = {
  id: string;
  vehicleId: string;
  driverId: string;
  type: "PRE_TRIP" | "POST_TRIP";
  submittedAt: string;
  defects: DvirDefect[];
  status: "CLEAR" | "DEFECT_OPEN" | "RESOLVED";
  workOrderId: string | null;
  odometerKm: number;
};
export type PmSchedule = {
  id: string;
  vehicleId: string;
  service: string;
  basis: "DAYS" | "KM" | "HOURS";
  interval: number;
  sinceLast: number;
  blocksDispatch: boolean;
};
export type AlertType = "COLD_CHAIN" | "GEOFENCE" | "CORRIDOR_DEVIATION" | "UNAUTHORIZED_MOVEMENT" | "FUEL_ANOMALY" | "DVIR_CRITICAL" | "GEOFENCE_OVERRIDE" | "HOS";
export type Alert = {
  id: string;
  type: AlertType;
  severity: "critical" | "serious" | "warning";
  vehicleId: string | null;
  branchId: string;
  message: string;
  at: string;
  acknowledged: boolean;
};
export type Geofence = { id: string; name: string; kind: "RADIAL" | "POLYGON"; radiusM: number | null; lat: number; lng: number; dwellSeconds: number };

export type RmaLine = { skuId: string; qty: number; serial: string | null; lot: string | null };
export type Rma = {
  id: string;
  number: string;
  orderId: string;
  merchantId: string;
  warehouseId: string;
  status: RmaStatus;
  reason: string;
  requestedAt: string;
  lines: RmaLine[];
  grade: RmaGrade | null;
  disposition: Disposition | null;
  perishable: boolean;
  coldChainBreach: boolean;
  photos: number;
  scanVerified: boolean;
  mrbEscalated: boolean;
  witness: string | null;
  inspector: string | null;
  receiver: string | null;
  creditIssued: boolean;
};

export type RateCard = {
  id: string;
  name: string;
  kind: "BUY" | "SELL";
  carrierId: string | null;
  merchantId: string | null;
  mode: FreightMode;
  lane: string;
  serviceTier: string;
  version: number;
  effectiveFrom: string;
  effectiveTo: string | null;
  status: "ACTIVE" | "SUPERSEDED" | "DRAFT";
  divisor: number;
  step: string;
  minCharge: string;
  fscPct: string;
  breaks: { minKg: string; ratePerKg: string }[];
  accessorials: { code: string; amount: string }[];
  currency: string;
};
export type CarrierInvoice = {
  id: string;
  carrierId: string;
  invoiceNumber: string;
  shipmentId: string;
  source: "EDI_210" | "API" | "OCR";
  receivedAt: string;
  invoiced: string;
  expected: string;
  status: "AUTO_APPROVED" | "EXCEPTION" | "DISPUTED" | "APPROVED_FOR_PAYMENT" | "PAID";
  queue: AuditQueue | null;
  evidence: { bol: boolean; epod: boolean; scaleWeightKg: number; billedWeightKg: number };
  lines: { code: string; invoiced: string; contracted: string }[];
  disputeNote: string | null;
  currency: string;
};
export type CodRecord = {
  id: string;
  routeId: string;
  driverId: string;
  hubId: string;
  date: string;
  expected: string;
  collected: string;
  status: CodStatus;
  denominations: Record<number, number>;
  deltas: { reason: string; amount: string }[];
  depositSlipId: string | null;
  handoverBy: string | null;
  discrepancyPhoto: boolean;
};
export type DepositSlip = {
  id: string;
  hubId: string;
  createdAt: string;
  amount: string;
  codIds: string[];
  bankRef: string | null;
  bankAmount: string | null;
  status: "GENERATED" | "DEPOSITED" | "MATCHED" | "MISMATCH";
  createdBy: string;
  matchedBy: string | null;
};
export type Settlement = {
  id: string;
  merchantId: string;
  cycle: "T+1" | "T+2";
  periodEnd: string;
  payoutDate: string;
  gross: string;
  deliveryFees: string;
  codFees: string;
  rtoFees: string;
  wht: string;
  clawbacks: string;
  net: string;
  status: "DRAFT" | "APPROVED" | "PAID";
};
export type FraudSignal = {
  id: string;
  subjectType: "DRIVER" | "CASHIER" | "MERCHANT";
  subjectId: string;
  name: string;
  score: number;
  reason: string;
};

export type AuditEvent = {
  id: string;
  at: string;
  actor: string;
  activeRole: string;
  tier: 1 | 2;
  table: string;
  action: "INSERT" | "UPDATE" | "DELETE" | "READ" | "LOGIN" | "ROLE_SWITCH" | "EXPORT";
  objectId: string;
  summary: string;
  ip: string;
  traceId: string;
};
export type JitGrant = {
  id: string;
  requesterId: string;
  role: string;
  justification: string;
  validFrom: string;
  validUntil: string;
  status: "PENDING" | "ACTIVE" | "EXPIRED" | "REJECTED";
  approvals: string[];
};
export type Notification = {
  id: string;
  channel: "WEB_PUSH" | "EMAIL" | "SMS" | "WHATSAPP" | "WEBHOOK";
  template: string;
  templateVersion: number;
  recipient: string;
  at: string;
  status: "QUEUED" | "SENT" | "DELIVERED" | "FAILED" | "OPTED_OUT";
};
export type KpiDay = {
  date: string;
  ordersShipped: number;
  otif: number;
  otd: number;
  perfectOrder: number;
  fillRate: number;
  invAccuracy: number;
  pickAccuracy: number;
  dockToStockHrs: number;
  ndrRescue: number;
  freightBillAccuracy: number;
  codMatchRate: number;
};

// ---------- Self-serve customer portal ----------
export type Customer = {
  id: string;
  name: string;
  email: string;
  phone: string;
  /** scrypt$<salt>$<hash> — never stored or logged in plaintext. */
  passwordHash: string;
  createdAt: string;
};

export type ParcelAddress = {
  name: string;
  phone: string;
  line1: string;
  city: string;
  postcode: string;
};

export type Booking = {
  id: string;
  number: string;
  customerId: string;
  orderId: string;
  shipmentId: string;
  sscc: string;
  createdAt: string;
  pickup: ParcelAddress & { date: string; slot: "MORNING" | "AFTERNOON" };
  recipient: ParcelAddress;
  parcel: { lengthCm: string; widthCm: string; heightCm: string; weightKg: string; pieces: number; contents: string; declaredValue: string; fragile: boolean };
  service: "STANDARD" | "EXPRESS" | "SAME_DAY";
  payment: "PAY_AT_PICKUP" | "COD";
  codAmount: string;
  quote: { chargeableKg: string; lines: { label: string; amount: string }[]; subtotal: string; gst: string; total: string };
  cancelledAt: string | null;
};
