import { useState } from "react";
import type { Product, Project } from "../types";
import type { ForgeBackup } from "../lib/forgeBackup";
import { invariant, productTypes, type Item, type Package, type Role } from "../lib/productionWire";
import { acceptPlan, confirmResult, productForItem, startProduction, startReplacement, updateWorkItem,
  type Decision, type PlanPreview, type WorkItem } from "../lib/productionWorkspace";
import { prepareReport } from "../lib/productionReport";

export type CommitProduction = (prepare: (snapshot: ForgeBackup) => ForgeBackup | Promise<ForgeBackup>) => Promise<ForgeBackup>;
export type ProductionSelection = { projectId: string; revisionId: string; item: Item; work: WorkItem };

const roleLabels: Record<Role, string> = { main: "Produk utama", bonus: "Bonus", bump: "Order bump", upsell: "Upsell" };
const controlClass = "rounded-lg border border-[var(--border)] bg-[var(--surface2)] px-3 py-2 text-sm text-[var(--text)]";
const buttonClass = controlClass + " hover:border-[var(--accent)] disabled:opacity-50";

function ItemPlacements({ itemId, packages }: { itemId: string; packages: Package[] }) {
  return <ul className="text-xs text-[var(--text2)]">
    {packages.flatMap(pkg => pkg.placements.filter(entry => entry.itemId === itemId).map(entry =>
      <li key={pkg.packageId + entry.role}>{roleLabels[entry.role]} · {pkg.title}{entry.required ? " (wajib)" : ""}</li>))}
  </ul>;
}

export function ProductionWorkspacePanel({ project, products, commit, review, onCloseReview, onChoose, onOpen, onGenerate, onFolder }: {
  project?: Project; products: Product[]; commit: CommitProduction;
  review: { preview: PlanPreview; choices: Record<string, Decision> } | null;
  onCloseReview: () => void; onChoose: (itemId: string, choice: Decision) => void;
  onOpen: (id: string) => void; onGenerate: (selection: ProductionSelection) => void; onFolder?: () => void;
}) {
  const pending = review?.preview;
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [selectedPackages, setSelectedPackages] = useState<Record<string, string[]>>({});
  const workspace = project?.productionWorkspace;
  const active = workspace?.revisions[workspace.active];
  const selected = workspace ? selectedPackages[workspace.active] ?? [] : [];
  const run = async (fn: () => Promise<void>) => {
    if (busy) return;
    setBusy(true); setError("");
    try { await fn(); }
    catch (e) { setError(e instanceof Error ? e.message : "Operasi produksi gagal."); }
    finally { setBusy(false); }
  };
  const update = async (item: Item, action: "start" | "replace" | "ready") => {
    invariant(project && workspace, "Workspace produksi tidak tersedia.");
    const revisionId = workspace.active;
    const saved = await commit(async snapshot => {
      const row = snapshot.projects.find(x => x.id === project.id);
      invariant(row?.productionWorkspace?.active === revisionId, "Revisi produksi sudah berubah.");
      const work = row.productionWorkspace.revisions[revisionId].items[item.itemId];
      const currentProduct = productForItem(row.id, work, snapshot.products);
      invariant(action !== "start" || currentProduct || work.status !== "needs_review" || !work.reservedProductId,
        "Tinjau hasil lama atau mulai produksi pengganti.");
      const next = action === "ready" ? await confirmResult(row, work, snapshot.products)
        : action === "replace" ? startReplacement(work)
        : currentProduct ? work : startProduction(work);
      return { ...snapshot, projects: snapshot.projects.map(x => x.id === row.id
        ? updateWorkItem(row, revisionId, item.itemId, () => next) : x) };
    });
    if (action !== "ready") {
      const work = saved.projects.find(p => p.id === project.id)!.productionWorkspace!.revisions[revisionId].items[item.itemId];
      onGenerate({ projectId: project.id, revisionId, item, work });
    }
  };
  if (!pending && !active) return null;
  return <section className="space-y-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 text-[var(--text)]">
    <h3 className="font-semibold">Production Plan ACS</h3>
    {error && <p role="alert">{error}</p>}
    {review && pending && <div className="space-y-2 rounded-lg border border-[var(--border)] p-3">
      <h4>Review {pending.envelope.payload.sourceProject.name} · {pending.envelope.payload.sourceProject.id}</h4>
      <p>{pending.envelope.payload.offer.mainOffer} · {pending.envelope.payload.offer.priceText || "Teks harga tidak tersedia"}</p>
      <details><summary>Rincian penawaran dan provenance</summary>
        <pre className="max-h-48 overflow-auto">{JSON.stringify({
          offer: pending.envelope.payload.offerDetails, provenance: pending.envelope.payload.provenance,
        }, null, 2)}</pre>
      </details>
      {pending.envelope.payload.items.map(item => {
        const choice = review.choices[item.itemId];
        const set = (next: Decision) => onChoose(item.itemId, next);
        return <fieldset key={item.itemId} className="space-y-2 rounded-lg border border-[var(--border)] p-3">
          <legend>{item.title}</legend>
          <ItemPlacements itemId={item.itemId} packages={pending.envelope.payload.packages} />
          <p>{item.description || "Brief belum tersedia. Periksa sebelum produksi."}</p>
          <label>Pemenuhan <select className={controlClass} value={choice?.fulfillment ?? ""} onChange={e => {
            const fulfillment = e.target.value as Decision["fulfillment"];
            if (fulfillment) set({ fulfillment, ...(fulfillment !== "external" && item.suggestedType ? { productType: item.suggestedType } : {}) });
          }}>
            <option value="" disabled>Pilih pemenuhan</option>
            <option value="produce_apf">Produksi dengan APF</option><option value="existing_apf">Produk APF existing</option>
            <option value="external">Eksternal</option>
          </select></label>
          {choice?.fulfillment === "external" && <label>Catatan pemenuhan <input className={controlClass} value={choice.externalNote ?? ""}
            onChange={e => set({ ...choice, externalNote: e.target.value })} /></label>}
          {choice && choice.fulfillment !== "external" && <label>Format <select className={controlClass} value={choice.productType ?? ""}
            onChange={e => set({ ...choice, productType: e.target.value as Decision["productType"], productId: undefined })}>
            <option value="">Pilih format</option>{productTypes.map(type => <option key={type}>{type}</option>)}
          </select></label>}
          {choice?.fulfillment === "existing_apf" && <label>Produk <select className={controlClass} value={choice.productId ?? ""}
            onChange={e => set({ ...choice, productId: e.target.value })}>
            <option value="">Pilih produk</option>{products.filter(p => p.type === choice.productType && p.content.trim()).map(p =>
              <option key={p.id} value={p.id}>{p.title} ({p.projectId} / {p.id})</option>)}
          </select></label>}
        </fieldset>;
      })}
      <button type="button" className={buttonClass} disabled={busy} onClick={() => { setError(""); onCloseReview(); }}>Batal</button>
      {" "}<button type="button" className={buttonClass} disabled={busy} onClick={() => void run(async () => {
        let selected = "";
        await commit(snapshot => {
          const accepted = acceptPlan(pending, snapshot.projects, snapshot.products, review.choices);
          selected = accepted.id;
          return { ...snapshot, projects: [accepted, ...snapshot.projects.filter(row => row.id !== selected)] };
        });
        onCloseReview();
        onOpen(selected);
      })}>Konfirmasi Production Plan</button>
    </div>}
    {active && project && <div className="space-y-2">
      <h4>Workspace · {active.envelope.payload.sourceProject.name}</h4>
      {onFolder && <button type="button" className={buttonClass} disabled={busy} onClick={onFolder}>Buka Folder Proyek</button>}
      {active.envelope.payload.items.map(item => {
        const work = active.items[item.itemId];
        const product = productForItem(project.id, work, products);
        return <div key={item.itemId} className="rounded border p-2">
          <strong>{item.title}</strong> · {work.status} · {work.fulfillment}
          <ItemPlacements itemId={item.itemId} packages={active.envelope.payload.packages} />
          {product && <span> · {product.title}</span>}
          {work.fulfillment === "produce_apf" && work.status !== "ready" &&
            (product || work.status !== "needs_review" || !work.reservedProductId) &&
            <button type="button" className="ml-2" disabled={busy} onClick={() => void run(() => update(item, "start"))}>
              {product ? "Buka hasil" : work.status === "in_progress" ? "Lanjutkan produksi" : "Mulai produksi"}
            </button>}
          {work.reservedProductId && work.fulfillment === "produce_apf" && work.status === "needs_review" &&
            <button type="button" className="ml-2" disabled={busy} onClick={() => void run(() => update(item, "replace"))}>
              Produksi pengganti tanpa menghapus hasil lama
            </button>}
          {(product || work.fulfillment === "external") &&
            <button type="button" className="ml-2" disabled={busy} onClick={() => void run(() => update(item, "ready"))}>
              {work.status === "ready" ? "Verifikasi ulang hasil" : "Konfirmasi hasil siap"}
            </button>}
        </div>;
      })}
      <fieldset>
        <legend>Paket untuk laporan ACS</legend>
        {active.envelope.payload.packages.map(pkg => <label className="block" key={pkg.packageId}>
          <input type="checkbox" checked={selected.includes(pkg.packageId)} onChange={e => {
            if (!workspace) return;
            setSelectedPackages(current => ({ ...current, [workspace.active]: e.target.checked
              ? [...selected, pkg.packageId] : selected.filter(id => id !== pkg.packageId) }));
          }} />{" "}{pkg.title}
        </label>)}
      </fieldset>
      <button type="button" disabled={busy || !selected.length} onClick={() => void run(async () => {
        let raw = "";
        await commit(async snapshot => {
          const current = snapshot.projects.find(row => row.id === project.id);
          invariant(current && current.productionWorkspace?.active === workspace?.active, "Revisi produksi sudah berubah.");
          const result = await prepareReport(current, snapshot.products, selected);
          raw = result.raw;
          return { ...snapshot, projects: snapshot.projects.map(row => row.id === project.id ? result.project : row) };
        });
        const href = URL.createObjectURL(new Blob([raw], { type: "application/json" }));
        const link = document.createElement("a");
        link.href = href;
        link.download = "alco-production-report.json";
        link.click();
        setTimeout(() => URL.revokeObjectURL(href), 1000);
      })}>Unduh Production Report</button>
    </div>}
  </section>;
}
