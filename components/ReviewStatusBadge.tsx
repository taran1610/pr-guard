import { ScanStatus } from "@prisma/client";

function statusClass(status: ScanStatus) {
  switch (status) {
    case ScanStatus.COMPLETED:
      return "text-emerald-700 bg-emerald-50";
    case ScanStatus.FAILED:
      return "text-red-700 bg-red-50";
    case ScanStatus.PROCESSING:
      return "text-amber-800 bg-amber-50";
    case ScanStatus.SKIPPED:
      return "text-slate-600 bg-slate-100";
    default:
      return "text-blue-800 bg-blue-50";
  }
}

export function ReviewStatusBadge({ status }: { status: ScanStatus }) {
  return (
    <span
      className={`inline-flex rounded-full px-2 py-1 text-xs font-medium ${statusClass(status)}`}
    >
      {status}
    </span>
  );
}
