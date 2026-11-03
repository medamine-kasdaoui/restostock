export function mayCollectPayment(input: {
  canRecordPayment: boolean;
  isCourier: boolean;
  status: string;
  paymentStatus?: string;
}): boolean;

export function mayCorrectPayment(input: {
  canCorrectPayment: boolean;
  hasUncorrectedPayment: boolean;
}): boolean;

export function quoteCashPayment(cashReceived: number | string, remainingAmount: number): {
  sufficient: boolean;
  changeReturned: number;
};
