import type { FormEventHandler, ReactElement } from "react";

export type RejectionReasonCode = "" | "STOCK_OUT" | "CLOSED" | "OTHER";

export function normalizeRejectionText(value: string): string;
export function isRejectionFormIncomplete(reasonCode: string, reasonText: string): boolean;
export function OrderRejectionDialog(props: {
  orderReference: string;
  reasonCode: RejectionReasonCode;
  reasonText: string;
  onReasonCodeChange: (value: RejectionReasonCode) => void;
  onReasonTextChange: (value: string) => void;
  onCancel: () => void;
  onSubmit: FormEventHandler<HTMLFormElement>;
  error?: string;
  busy?: boolean;
}): ReactElement;
