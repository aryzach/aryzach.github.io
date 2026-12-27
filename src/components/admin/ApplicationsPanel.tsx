import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  applicationQuestions,
  type HardwareApplication,
} from "../../../supabase/functions/_shared/hardwareApplication";

type Row = {
  id: string;
  role: string;
  submitted_at: string;
  name: string;
  email: string;
  phone: string;
};
type Detail = {
  id: string;
  role: string;
  submitted_at: string;
  application: HardwareApplication;
};
export default function ApplicationsPanel({
  onRead,
}: {
  onRead?: (
    request: Record<string, unknown>,
  ) => Promise<{ applications?: Row[]; application?: Detail | null }>;
}) {
  const [rows, setRows] = useState<Row[]>([]),
    [busy, setBusy] = useState(true),
    [error, setError] = useState("");
  const [more, setMore] = useState(false),
    [selected, setSelected] = useState<Row | null>(null),
    [detail, setDetail] = useState<Detail | null>(null);
  const [detailBusy, setDetailBusy] = useState(false),
    [detailError, setDetailError] = useState("");
  const generation = useRef(0);
  const refresh = useCallback(async () => {
    setBusy(true);
    setError("");
    try {
      const result = onRead
        ? await onRead({ action: "list_hardware_applications" })
        : { applications: [] };
      if (!Array.isArray(result.applications))
        throw Error("Unable to load applications.");
      setRows(result.applications);
      setMore(result.applications.length === 50);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }, [onRead]);
  useEffect(() => {
    void refresh();
  }, [refresh]);
  async function open(row: Row) {
    const version = ++generation.current;
    setSelected(row);
    setDetail(null);
    setDetailError("");
    setDetailBusy(true);
    try {
      const result = await onRead!({
        action: "get_hardware_application",
        id: row.id,
      });
      if (generation.current === version) {
        if (!result.application)
          throw Error("Application not found. Refresh the list.");
        setDetail(result.application);
      }
    } catch (e) {
      if (generation.current === version) setDetailError((e as Error).message);
    } finally {
      if (generation.current === version) setDetailBusy(false);
    }
  }
  return (
    <section aria-label="Applications" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">Applications</h2>
          <p className="text-sm text-muted-foreground">
            Founding Hardware Engineer · Newest submissions first
          </p>
        </div>
        <Button
          variant="outline"
          disabled={busy}
          onClick={() => void refresh()}
        >
          Refresh applications
        </Button>
      </div>
      {!onRead && (
        <p className="text-sm text-muted-foreground">
          Local preview. Live applications are available on the live admin page.
        </p>
      )}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      {busy && <p role="status">Loading applications…</p>}
      <div className="overflow-auto rounded-lg border bg-card">
        <table className="w-full min-w-[650px] text-left text-sm">
          <thead className="bg-muted">
            <tr>
              {["Submitted", "Name", "Email", "Phone", "Application"].map(
                (t) => (
                  <th key={t} className="px-4 py-3 font-medium">
                    {t}
                  </th>
                ),
              )}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id} className="border-t">
                <td className="whitespace-nowrap px-4 py-3">
                  {new Date(row.submitted_at).toLocaleString()}
                </td>
                <td className="px-4 py-3 font-medium">{row.name}</td>
                <td className="px-4 py-3">{row.email}</td>
                <td className="px-4 py-3">{row.phone}</td>
                <td className="px-4 py-3">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => void open(row)}
                  >
                    View application
                  </Button>
                </td>
              </tr>
            ))}
            {!busy && !error && !rows.length && (
              <tr>
                <td colSpan={5} className="p-6 text-muted-foreground">
                  No applications yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {more && (
        <Button
          variant="outline"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            setError("");
            try {
              const last = rows[rows.length - 1];
              const result = await onRead!({
                action: "list_hardware_applications",
                before: last.submitted_at,
                beforeId: last.id,
              });
              if (!Array.isArray(result.applications))
                throw Error("Unable to load applications.");
              const page = result.applications;
              setRows((current) => [...current, ...page]);
              setMore(result.applications.length === 50);
            } catch (e) {
              setError((e as Error).message);
            } finally {
              setBusy(false);
            }
          }}
        >
          Load older applications
        </Button>
      )}
      <Dialog
        open={!!selected}
        onOpenChange={(value) => {
          if (!value) {
            generation.current++;
            setSelected(null);
            setDetail(null);
          }
        }}
      >
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>{selected?.name || "Application"}</DialogTitle>
          </DialogHeader>
          {detailBusy && <p role="status">Loading application…</p>}
          {detailError && (
            <div>
              <p role="alert" className="text-destructive">
                {detailError}
              </p>
              <Button
                className="mt-3"
                onClick={() => selected && void open(selected)}
              >
                Retry
              </Button>
            </div>
          )}
          {detail && (
            <div className="space-y-6 break-words text-sm">
              <p className="text-muted-foreground">
                {detail.role} · {new Date(detail.submitted_at).toLocaleString()}
              </p>
              <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2">
                <dt>Email</dt>
                <dd>{detail.application.email}</dd>
                <dt>Phone</dt>
                <dd>{detail.application.phone}</dd>
              </dl>
              <section>
                <h3 className="font-semibold">Shared work</h3>
                <a
                  className="mt-2 block text-primary underline"
                  href={detail.application.work_url}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {detail.application.work_url} ↗
                </a>
              </section>
              {applicationQuestions.map((q) => (
                <section key={q.name}>
                  <h3 className="font-semibold">{q.label}</h3>
                  <p className="mt-2 whitespace-pre-wrap leading-relaxed">
                    {detail.application[q.name]}
                  </p>
                </section>
              ))}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </section>
  );
}
