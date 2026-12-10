import { isOfferHandoff, readOfferHandoff } from "./offerHandoff";
import { previewPlan } from "./productionWorkspace";
import { ACS, APF, version } from "./productionWire";

export async function readImportJson(raw: string) {
  let value: any;
  try {
    value = JSON.parse(raw);
  } catch {
    throw new Error("Sintaks JSON tidak valid. Pilih ulang file atau periksa teks JSON.");
  }
  if (!isOfferHandoff(value)) return { kind: "local" as const, value };
  if (new TextEncoder().encode(raw).length > 10 * 1024 * 1024) throw new Error("Handoff melebihi batas 10 MiB.");
  if ("envelope" in value || "type" in value) {
    const envelope = value.envelope;
    if (!envelope || typeof envelope !== "object" || Array.isArray(envelope)) {
      throw new Error("Berkas handoff harus memiliki objek envelope.");
    }
    if (envelope.type !== "alco.offer-to-forge") {
      throw new Error(envelope.type === "alco.forge-to-creative"
        ? "Production Report ditujukan untuk ACS. Impor file ini di ACS."
        : "Tipe handoff tidak didukung. Pilih Production Plan atau Offer dari ACS.");
    }
    if (envelope.version !== version && envelope.version !== "1.0.0") {
      throw new Error(!envelope.version ? "Versi handoff tidak tercantum."
        : "Versi handoff tidak didukung. Gunakan Production Plan V1.1 atau Offer V1.0.");
    }
    if (envelope.sourceApp !== ACS) throw new Error("Sumber handoff harus ALCO Creative System.");
    if (envelope.targetApp !== APF) throw new Error("Tujuan handoff harus ALCO Product Forge.");
    if (typeof value.checksum !== "string" || !/^[\da-f]{64}$/.test(value.checksum)) {
      throw new Error("Checksum handoff hilang atau formatnya tidak valid.");
    }
    if (envelope.version === version) return { kind: "plan" as const, preview: await previewPlan(raw) };
  }
  return { kind: "offer" as const, preview: await readOfferHandoff(value) };
}
