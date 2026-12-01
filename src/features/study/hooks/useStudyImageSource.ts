import { useEffect, useState } from "react";
import { getStudyImage } from "@/local/imageFileStore";
import { parseStudyImageReference } from "@/local/studyImageReference";
import { isLocalAppRuntime } from "@/local/runtime";

/** Load native images only when displayed, release the object URL when the consumer changes or unmounts. */
export function useStudyImageSource(source: string | null | undefined): { url: string | null; failed: boolean } {
  const [loaded, setLoaded] = useState<{ key: string; url: string | null; failed: boolean } | null>(null);
  const [revision, setRevision] = useState(0);
  const native = parseStudyImageReference(source);
  useEffect(() => {
    if (typeof window === "undefined" || !source || !parseStudyImageReference(source)) return;
    const onReady = (event: Event) => { if ((event as CustomEvent<string>).detail === source) setRevision((value) => value + 1); };
    window.addEventListener("piteco-image-ready", onReady);
    return () => window.removeEventListener("piteco-image-ready", onReady);
  }, [source]);
  useEffect(() => {
    if (!source) return;
    const ref = parseStudyImageReference(source);
    if (!ref) return;
    let active = true;
    let objectUrl: string | null = null;
    void getStudyImage(ref).then((blob) => {
      if (!active) return;
      objectUrl = URL.createObjectURL(blob);
      setLoaded({ key: source, url: objectUrl, failed: false });
    }).catch(() => {
      if (!active) return;
      setLoaded({ key: source, url: null, failed: true });
      // Receiving metadata does not download the library. A visible or prefetched image requests one bounded job.
      if (isLocalAppRuntime()) void Promise.all([
        import("@/local/imageTransferQueue"), import("@/features/personal-progress/cloudLibrarySync"),
      ]).then(([queue, sync]) => queue.imageTransferQueue(sync.localSyncDatabase).enqueue("local-admin", ref, "download")).catch(() => undefined);
    });
    return () => { active = false; if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [source, revision]);
  if (!source) return { url: null, failed: false };
  if (!native && source.startsWith("piteco-image:")) return { url: null, failed: true };
  if (!native) return { url: source, failed: false };
  if (loaded?.key !== source) return { url: null, failed: false };
  return { url: loaded.url, failed: loaded.failed };
}
