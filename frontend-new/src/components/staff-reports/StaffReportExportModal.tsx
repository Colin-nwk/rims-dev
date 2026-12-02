import { Button } from "@/components/ui/button";
import { Modal, ModalFooter } from "@/components/ui/Modal";
import { getErrorMessage } from "@/lib/api/errors";
import { useExportStaffReport, type ReportOption, type StaffReportColumn, type StaffReportRequest } from "@/lib/api/staff-reports";
import { AlertTriangle, Download, FileImage, FileText, Files, ScrollText } from "lucide-react";
import { type RefObject, useState } from "react";
import { toast } from "react-toastify";

type ExportFormat = "pdf" | "word" | "image" | "document";
const formatMeta: Record<ExportFormat, { label: string; description: string; extension: string; icon: typeof FileText }> = {
  pdf: { label: "PDF", description: "Print-ready full report", extension: "pdf", icon: FileText },
  word: { label: "Word", description: "Editable Word document", extension: "doc", icon: ScrollText },
  image: { label: "Image", description: "PNG of the current view", extension: "png", icon: FileImage },
  document: { label: "Document", description: "Portable HTML document", extension: "html", icon: Files },
};

function saveBlob(blob: Blob, extension: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `staff-report-${new Date().toISOString().slice(0, 10)}.${extension}`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

/** Width of the view including tables that scroll sideways, so the PNG is not clipped. */
function fullWidth(target: HTMLElement) {
  const scrollers = Array.from(target.querySelectorAll<HTMLElement>(".overflow-x-auto"));
  return Math.max(target.scrollWidth, ...scrollers.map((node) => node.scrollWidth + 2));
}

type Props = {
  onClose: () => void;
  columns: StaffReportColumn[];
  formats: ReportOption[];
  request: StaffReportRequest;
  captureTarget: RefObject<HTMLDivElement | null>;
  activeView: "summary" | "details";
  rowCount: number;
  pdfRowLimit?: number;
};

/** Mount only while open, so each export starts from the default columns and format. */
export function StaffReportExportModal({ onClose, columns, formats, request, captureTarget, activeView, rowCount, pdfRowLimit }: Props) {
  const defaults = columns.filter((column) => column.default).map((column) => column.key);
  const [selected, setSelected] = useState<string[]>(defaults);
  const [format, setFormat] = useState<ExportFormat>("pdf");
  const [capturing, setCapturing] = useState(false);
  const exportReport = useExportStaffReport();
  const busy = exportReport.isPending || capturing;
  const pdfTooLarge = pdfRowLimit !== undefined && rowCount > pdfRowLimit;

  const download = async () => {
    try {
      if (format === "image") {
        const target = captureTarget.current;
        if (!target) throw new Error("The report view is not available to capture.");
        setCapturing(true);
        const { default: html2canvas } = await import("html2canvas");
        const width = fullWidth(target);
        const canvas = await html2canvas(target, {
          backgroundColor: "#ffffff",
          scale: 2,
          useCORS: true,
          width,
          windowWidth: width,
          onclone: (_document, clone) => {
            clone.style.width = `${width}px`;
            clone.querySelectorAll<HTMLElement>(".overflow-x-auto").forEach((node) => {
              node.style.overflow = "visible";
            });
          },
        });
        const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
        if (!blob) throw new Error("The report image could not be created.");
        saveBlob(blob, formatMeta.image.extension);
      } else {
        const blob = await exportReport.mutateAsync({ request, columns: selected, format });
        saveBlob(blob, formatMeta[format].extension);
      }
      toast.success(`${formatMeta[format].label} report downloaded`);
      onClose();
    } catch (error) {
      toast.error(getErrorMessage(error, "Staff report export failed. Please try again."));
    } finally {
      setCapturing(false);
    }
  };

  const categories = columns.reduce<Record<string, StaffReportColumn[]>>((groups, column) => {
    (groups[column.category] ??= []).push(column);
    return groups;
  }, {});
  const availableFormats = formats.map((option) => String(option.id)).filter((value): value is ExportFormat => value in formatMeta);
  const setCategory = (items: StaffReportColumn[], checked: boolean) => {
    const keys = items.map((item) => item.key);
    setSelected((current) => (checked ? [...new Set([...current, ...keys])] : current.filter((key) => !keys.includes(key))));
  };

  return (
    <Modal
      isOpen
      onClose={busy ? () => undefined : onClose}
      title="Export staff report"
      description={`PDF, Word and Document include all ${rowCount.toLocaleString()} matching staff. Image captures the current tab.`}
      size="lg"
    >
      <div className="space-y-5">
        <fieldset>
          <legend className="mb-2 text-sm font-semibold text-slate-800">Format</legend>
          <div className="grid gap-2 sm:grid-cols-2">
            {availableFormats.map((value) => {
              const item = formatMeta[value];
              const Icon = item.icon;
              return (
                <label key={value} className={`flex cursor-pointer items-start gap-3 rounded-lg border p-3 transition-colors focus-within:ring-2 focus-within:ring-ncos-green-500 ${format === value ? "border-ncos-green-600 bg-ncos-green-50" : "border-slate-200 hover:bg-slate-50"}`}>
                  <input type="radio" name="export-format" value={value} checked={format === value} onChange={() => setFormat(value)} className="sr-only" />
                  <Icon className="mt-0.5 h-5 w-5 shrink-0 text-ncos-green-700" />
                  <span>
                    <span className="block text-sm font-semibold text-slate-900">{item.label}</span>
                    <span className="block text-xs text-slate-500">{item.description}</span>
                  </span>
                </label>
              );
            })}
          </div>
        </fieldset>

        {format === "pdf" && pdfTooLarge ? (
          <div role="alert" className="flex gap-3 rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
            <AlertTriangle className="h-5 w-5 shrink-0" />
            <p>
              PDF export is limited to {pdfRowLimit.toLocaleString()} staff, and this report has {rowCount.toLocaleString()}. Narrow the filters, or choose Word or Document.
            </p>
          </div>
        ) : null}

        {format === "image" ? (
          <div className="rounded-lg border border-blue-200 bg-blue-50 p-4 text-sm text-blue-800">
            The PNG will capture the visible <strong>{activeView === "summary" ? "Statistics" : "Details"}</strong> tab. Switch tabs before exporting to capture the other view.
          </div>
        ) : (
          <div className="max-h-[45vh] space-y-4 overflow-y-auto pr-1">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
              <span className="font-medium text-slate-600">{selected.length} of {columns.length} columns</span>
              <button type="button" className="font-semibold text-ncos-green-700 hover:text-ncos-green-900" onClick={() => setSelected(columns.map((column) => column.key))}>Select all</button>
              <button type="button" className="font-semibold text-ncos-green-700 hover:text-ncos-green-900" onClick={() => setSelected(defaults)}>Defaults</button>
              <button type="button" className="font-semibold text-slate-500 hover:text-red-700" onClick={() => setSelected([])}>Clear</button>
            </div>
            {Object.entries(categories).map(([category, items]) => {
              const allChecked = items.every((item) => selected.includes(item.key));
              return (
                <fieldset key={category}>
                  <legend className="mb-2 flex w-full items-center justify-between gap-2 text-sm font-semibold text-slate-800">
                    {category}
                    <button type="button" className="whitespace-nowrap text-xs font-semibold text-ncos-green-700 hover:text-ncos-green-900" onClick={() => setCategory(items, !allChecked)}>
                      {allChecked ? "Clear section" : "Select section"}
                    </button>
                  </legend>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {items.map((column) => (
                      <label key={column.key} className="flex items-center gap-2 rounded-lg border border-slate-200 p-2.5 text-sm hover:bg-slate-50">
                        <input type="checkbox" checked={selected.includes(column.key)} onChange={(event) => setSelected((current) => (event.target.checked ? [...current, column.key] : current.filter((key) => key !== column.key)))} className="h-4 w-4 accent-ncos-green-700" />
                        {column.label}
                      </label>
                    ))}
                  </div>
                </fieldset>
              );
            })}
          </div>
        )}
      </div>
      <ModalFooter>
        <Button variant="ghost" size="sm" onClick={onClose} disabled={busy}>Cancel</Button>
        <Button
          size="sm"
          isLoading={busy}
          disabled={(format !== "image" && selected.length === 0) || (format === "pdf" && pdfTooLarge) || rowCount === 0}
          onClick={download}
        >
          <Download className="mr-2 h-4 w-4" />
          Download {formatMeta[format].label}
        </Button>
      </ModalFooter>
    </Modal>
  );
}
