<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from "vue";
import { onBeforeRouteLeave, useRoute, useRouter } from "vue-router";
import { useConfirm } from "primevue/useconfirm";
import { marked } from "marked";
import { get, post, put } from "../api";
import { useAuth } from "../stores/auth";
import { useBuild } from "../composables/useBuild";
import { useNotify } from "../composables/useNotify";
import { htmlToText, isAscii, todayISO } from "../utils";
import { autoDescription, slugForLang } from "../../lib/seo-text";
import RichEditor from "../components/RichEditor.vue";
import MediaDialog, { type PickedImage } from "../components/MediaDialog.vue";

type Lang = "en" | "zh";

const route = useRoute();
const router = useRouter();
const auth = useAuth();
const notify = useNotify();
const confirm = useConfirm();
const build = useBuild();

const isNew = computed(() => !route.params.id);
const loading = ref(true);
const saving = ref(false);
const dirty = ref(false);
let ready = false;

const lang = ref<Lang>("en");
const p = reactive({
  id: null as number | null,
  slug: "",
  translationKey: "",
  title: "",
  description: "",
  body: "",
  status: "draft" as "draft" | "published",
  pubDate: todayISO(),
  author: auth.user?.name ?? "Yifang Admin",
  coverUrl: "",
  coverAlt: "",
  coverSrcset: "",
  coverOgUrl: "",
  ogUrl: "",
  tags: [] as string[],
  createdBy: null as number | null,
});
const original = reactive({ slug: "", status: "draft" });
const sibling = ref<{ id: number; slug: string; title: string; status: string } | null>(null);
const mdBanner = ref(false);
const trBanner = ref(false);
const noticeText = ref("");
const rebuildAfter = ref(true);

let slugAuto = true;
let descAuto = true;
const editor = ref<InstanceType<typeof RichEditor>>();

// ---------- kategori ----------
const allCategories = ref<any[]>([]);
const newCategory = ref("");
const catOptions = computed(() =>
  allCategories.value.map((c) => (lang.value === "zh" ? c.nameZh : c.nameEn)).filter((n): n is string => Boolean(n))
);
async function addCategory() {
  const name = newCategory.value.trim();
  if (!name) return;
  try {
    const body = lang.value === "zh" ? { nameZh: name } : { nameEn: name };
    const c = (await post("/categories", body)).category;
    allCategories.value.push(c);
    const label = lang.value === "zh" ? c.nameZh : c.nameEn;
    if (label && !p.tags.includes(label)) p.tags = [...p.tags, label];
    newCategory.value = "";
    notify.ok(`Kategori "${label}" disimpan dan dipilih`);
  } catch (e) {
    notify.err(e);
  }
}

// ---------- pemuatan ----------
function mdToHtml(md: string): string {
  const html = marked.parse(md, { async: false }) as string;
  return html
    .replace(/<h1(\s|>)/gi, "<h2$1").replace(/<\/h1>/gi, "</h2>")
    .replace(/<h[56](\s|>)/gi, "<h4$1").replace(/<\/h[56]>/gi, "</h4>");
}

function applyPost(x: any) {
  Object.assign(p, {
    id: x.id,
    slug: x.slug,
    translationKey: x.translationKey ?? "",
    title: x.title,
    description: x.description ?? "",
    status: x.status,
    pubDate: x.pubDate,
    author: x.author,
    coverUrl: x.coverUrl ?? "",
    coverAlt: x.coverAlt ?? "",
    coverSrcset: x.coverSrcset ?? "",
    coverOgUrl: x.coverOgUrl ?? "",
    ogUrl: x.ogUrl ?? "",
    tags: x.tags ?? [],
    createdBy: x.createdBy,
  });
  original.slug = x.slug;
  original.status = x.status;
  sibling.value = x.sibling ?? null;
}

async function init() {
  loading.value = true;
  ready = false;
  trBanner.value = false;
  mdBanner.value = false;
  noticeText.value = "";
  try {
    allCategories.value = (await get("/categories")).categories;
    if (!isNew.value) {
      const x = (await get(`/posts/${route.params.id}`)).post;
      lang.value = x.lang;
      applyPost(x);
      if (x.format === "md") {
        mdBanner.value = Boolean(x.body.trim());
        p.body = mdToHtml(x.body);
      } else p.body = x.body;
      slugAuto = false;
      descAuto = !x.description;
    } else {
      lang.value = route.query.lang === "zh" ? "zh" : "en";
      const key = typeof route.query.key === "string" ? route.query.key : "";
      Object.assign(p, { id: null, slug: "", translationKey: "", title: "", description: "", body: "", status: "draft", pubDate: todayISO(), author: auth.user?.name ?? "Yifang Admin", coverUrl: "", coverAlt: "", coverSrcset: "", coverOgUrl: "", ogUrl: "", tags: [] });
      original.slug = "";
      original.status = "draft";
      sibling.value = null;
      slugAuto = true;
      descAuto = true;
      if (key) {
        if (lang.value === "zh") p.translationKey = key;
        else {
          p.slug = key; // membuat versi EN dari artikel Mandarin: slug mengikuti kunci
          slugAuto = false;
        }
        const other = lang.value === "zh" ? "en" : "zh";
        const pair = (await get(`/posts/pair?key=${encodeURIComponent(key)}&lang=${other}`)).post;
        sibling.value = pair ? { id: pair.id, slug: pair.slug, title: pair.title, status: pair.status } : null;
      }
    }
    if (route.query.translated === "1") await importTranslation();
  } catch (e) {
    notify.err(e);
    router.replace("/posts");
  } finally {
    loading.value = false;
    await nextTick();
    ready = true;
    dirty.value = route.query.translated === "1" ? dirty.value : false;
  }
}

onMounted(init);
watch(() => route.params.id, (n, o) => n !== o && init());
watch(() => route.query.translated, (n) => n === "1" && !loading.value && importTranslation());
watch(p, () => ready && (dirty.value = true), { deep: true });

// ---------- slug & deskripsi otomatis ----------
let slugTimer: number | undefined;
async function suggestSlug() {
  const base = slugForLang(p.title, lang.value);
  if (!base) return;
  try {
    const q = new URLSearchParams({ lang: lang.value, slug: base });
    if (p.id) q.set("exceptId", String(p.id));
    p.slug = (await get(`/posts/slug?${q}`)).slug;
  } catch {
    p.slug = base;
  }
}
watch(
  () => p.title,
  () => {
    if (!slugAuto) return;
    window.clearTimeout(slugTimer);
    slugTimer = window.setTimeout(suggestSlug, 350);
  }
);
function regenSlug() {
  slugAuto = true;
  suggestSlug();
}
function onSlugInput(v: string | undefined) {
  slugAuto = false;
  const clean = lang.value === "zh" ? (v ?? "").replace(/[^\p{Script=Han}A-Za-z0-9-]/gu, "") : (v ?? "").replace(/[^A-Za-z0-9-]/g, "");
  p.slug = clean.slice(0, 160);
}

const bodyText = computed(() => htmlToText(p.body));
let descTimer: number | undefined;
function autoDesc(force = false) {
  if (!force && !descAuto) return;
  const d = autoDescription(bodyText.value, p.title, lang.value);
  if (d) p.description = d;
}
watch(bodyText, (t) => {
  if (!descAuto || t.length < 200) return;
  window.clearTimeout(descTimer);
  descTimer = window.setTimeout(() => autoDesc(), 700);
});
function forceAutoDesc() {
  descAuto = true;
  autoDesc(true);
}
function onDescInput(v: string | undefined) {
  descAuto = false;
  p.description = v ?? "";
}
const aiBusy = ref(false);
async function aiDescription() {
  aiBusy.value = true;
  try {
    const r = await post("/ai", { task: "description", lang: lang.value, title: p.title, body: bodyText.value, category: p.tags[0] ?? "" });
    p.description = r.description;
    descAuto = false;
  } catch (e) {
    notify.err(e);
  } finally {
    aiBusy.value = false;
  }
}

// ---------- gambar ----------
const dlg = reactive({ visible: false, mode: "inline" as "inline" | "cover" | "og", file: null as File | null });
function openDialog(mode: "inline" | "cover" | "og", file?: File) {
  dlg.mode = mode;
  dlg.file = file ?? null;
  dlg.visible = true;
}
const baseSlug = computed(() => (lang.value === "en" ? p.slug : p.translationKey || (isAscii(p.slug) ? p.slug : "")));

function onPick(img: PickedImage) {
  if (dlg.mode === "inline") {
    editor.value?.insertImage({
      src: img.inlineUrl,
      alt: img.alt,
      width: img.inlineWidth || null,
      height: img.inlineHeight || null,
      srcset: img.inlineSrcset,
      sizes: img.inlineSrcset ? "(max-width: 768px) 100vw, 720px" : null,
      class: `img-${img.align}`,
    });
  } else if (dlg.mode === "cover") {
    p.coverUrl = img.url;
    p.coverSrcset = img.srcset ?? "";
    p.coverOgUrl = img.ogUrl ?? "";
    p.coverAlt = img.alt || p.coverAlt;
  } else p.ogUrl = img.url;
}
const ogPreview = computed(() => p.ogUrl || p.coverOgUrl || p.coverUrl);

// ---------- terjemahan ----------
const translating = ref(false);
const pairKey = computed(() => p.translationKey || p.slug);

function startTranslate() {
  if (!p.slug) return notify.warn("Isi judul dulu (slug dipakai sebagai kunci pasangan terjemahan).");
  confirm.require({
    header: "Terjemahkan ke Mandarin",
    message: sibling.value
      ? "Hasil terjemahan akan dimuat ke form versi ZH yang sudah ada (belum tersimpan sampai Anda menyimpan). Lanjutkan?"
      : "Artikel diterjemahkan dengan AI dan dibuka sebagai versi ZH yang masih bisa diedit. Lanjutkan?",
    icon: "pi pi-language",
    acceptProps: { label: "Terjemahkan", size: "small" },
    rejectProps: { label: "Batal", severity: "secondary", outlined: true, size: "small" },
    accept: translate,
  });
}

async function translate() {
  editor.value?.syncFromHtml();
  translating.value = true;
  try {
    const r = await post("/ai", {
      task: "translate",
      title: p.title.trim(),
      description: p.description.trim(),
      body: p.body,
      imageAlt: p.coverAlt,
      tags: p.tags,
    });
    // slug Mandarin: pastikan belum dipakai artikel ZH lain
    let zhSlug: string = r.slug ?? "";
    if (zhSlug) {
      const q = new URLSearchParams({ lang: "zh", slug: zhSlug });
      if (sibling.value) q.set("exceptId", String(sibling.value.id));
      try {
        zhSlug = (await get(`/posts/slug?${q}`)).slug;
      } catch {
        /* pakai apa adanya */
      }
    }
    sessionStorage.setItem(
      "yf-translation",
      JSON.stringify({
        key: pairKey.value,
        zhSlug,
        title: r.title,
        description: r.description,
        body: r.body,
        imageAlt: r.imageAlt,
        tags: r.tags,
        cover: { url: p.coverUrl, srcset: p.coverSrcset, ogUrl: p.coverOgUrl },
        pubDate: p.pubDate,
        author: p.author,
      })
    );
    dirty.value = false;
    await router.push(
      sibling.value
        ? { path: `/posts/${sibling.value.id}`, query: { translated: "1" } }
        : { path: "/posts/new", query: { lang: "zh", key: pairKey.value, translated: "1" } }
    );
  } catch (e) {
    notify.err(e);
  } finally {
    translating.value = false;
  }
}

async function importTranslation() {
  const raw = sessionStorage.getItem("yf-translation");
  sessionStorage.removeItem("yf-translation");
  const { translated: _t, ...rest } = route.query;
  router.replace({ query: rest });
  if (!raw || lang.value !== "zh") return;
  try {
    const t = JSON.parse(raw);
    if (t.key !== p.translationKey) return;
    if (!isNew.value && !window.confirm("Versi ZH sudah ada. Isi form diganti dengan hasil terjemahan baru? (belum tersimpan sampai Anda menyimpan)")) return;
    p.title = t.title;
    p.description = t.description || "";
    descAuto = !t.description;
    p.body = t.body;
    p.coverAlt = t.imageAlt || p.coverAlt;
    p.tags = Array.isArray(t.tags) ? t.tags : [];
    if (t.cover?.url) Object.assign(p, { coverUrl: t.cover.url, coverSrcset: t.cover.srcset ?? "", coverOgUrl: t.cover.ogUrl ?? "" });
    if (t.pubDate && isNew.value) p.pubDate = t.pubDate;
    // slug Mandarin dari terjemahan: untuk artikel baru, atau versi ZH lama yang masih berslug Latin
    if (t.zhSlug && (isNew.value || isAscii(p.slug))) {
      p.slug = t.zhSlug;
      slugAuto = false;
      if (!isNew.value && p.slug !== original.slug) {
        noticeText.value = `Slug diganti ke versi Mandarin (${p.slug}). Slug lama "${original.slug}" otomatis dialihkan (redirect 301) setelah disimpan.`;
      }
    } else if (isNew.value) {
      slugAuto = true;
      suggestSlug();
    }
    trBanner.value = true;
    dirty.value = true;
  } catch {
    /* data rusak: abaikan */
  }
}

// ---------- SEO ----------
const T = computed(() => (lang.value === "zh" ? { title: [12, 32], desc: [60, 110] } : { title: [30, 65], desc: [120, 160] }));
const len = (s: string) => Array.from(s.trim()).length;
const inRange = (n: number, [a, b]: number[]) => n >= a && n <= b;
const counter = (n: number, r: number[]) => ({ text: `${n} karakter · ideal ${r[0]}–${r[1]}`, ok: inRange(n, r) });
const titleCount = computed(() => counter(len(p.title), T.value.title));
const descCount = computed(() => counter(len(p.description), T.value.desc));

const checklist = computed<[boolean, string][]>(() => {
  const words = lang.value === "zh" ? (bodyText.value.match(/[\u4e00-\u9fff]/g) ?? []).length / 2 : (bodyText.value.match(/\S+/g) ?? []).length;
  const alts = [...p.body.matchAll(/<img\b[^>]*>/gi)].map((m) => m[0].match(/alt="([^"]*)"/i)?.[1] ?? "");
  const slugOk =
    lang.value === "zh"
      ? /^[\p{Script=Han}A-Za-z0-9]+(-[\p{Script=Han}A-Za-z0-9]+)*$/u.test(p.slug) && Array.from(p.slug).length <= 30
      : /^[A-Za-z0-9]+(-[A-Za-z0-9]+)*$/.test(p.slug) && p.slug.length <= 70;
  return [
    [inRange(len(p.title), T.value.title), `Judul ${T.value.title[0]}–${T.value.title[1]} karakter`],
    [inRange(len(p.description), T.value.desc), `Meta description ${T.value.desc[0]}–${T.value.desc[1]} karakter`],
    [slugOk, "Slug rapi dan tidak terlalu panjang"],
    [Boolean(p.coverUrl) && p.coverAlt.trim().length > 3, "Gambar sampul + alt text"],
    [Boolean(ogPreview.value), "Gambar OG (khusus atau dari sampul)"],
    [words >= 300, "Isi minimal ±300 kata"],
    [/<h2[\s>]/i.test(p.body), "Ada sub-judul H2"],
    [alts.every((a) => a.trim().length > 0), "Semua gambar di artikel punya alt text"],
    [p.tags.length >= 1, "Minimal 1 kategori"],
  ];
});
const score = computed(() => checklist.value.filter(([ok]) => ok).length);

const siteHost = location.host;
const slugChanged = computed(() => !isNew.value && original.slug && p.slug !== original.slug);

// ---------- simpan ----------
const canPublish = computed(() => auth.can("posts.publish"));
const canEdit = computed(() => isNew.value || auth.can("posts.edit_all") || (p.createdBy === auth.user?.id && auth.can("posts.edit_own")));

async function save(status: "draft" | "published") {
  editor.value?.syncFromHtml();
  if (!p.title.trim()) return notify.warn("Judul belum diisi");
  if (!p.slug) return notify.warn("Slug belum ada. Isi judul atau ketik slug.");
  if (status === "published" && !p.coverUrl && !window.confirm("Artikel belum punya gambar sampul. Tetap terbitkan?")) return;

  const payload = {
    lang: lang.value,
    slug: p.slug,
    translationKey: lang.value === "zh" ? p.translationKey || undefined : undefined,
    title: p.title,
    description: p.description,
    body: editor.value?.getHTML() ?? p.body,
    format: "html",
    status,
    pubDate: p.pubDate,
    author: p.author,
    coverUrl: p.coverUrl || null,
    coverAlt: p.coverAlt || null,
    coverSrcset: p.coverSrcset || null,
    coverOgUrl: p.coverOgUrl || null,
    ogUrl: p.ogUrl || null,
    tags: p.tags,
  };
  const wasPublished = original.status === "published";
  saving.value = true;
  try {
    const r = isNew.value ? await post("/posts", payload) : await put(`/posts/${p.id}`, payload);
    const created = isNew.value;
    ready = false;
    applyPost(r.post);
    await nextTick();
    ready = true;
    dirty.value = false;
    mdBanner.value = false;
    notify.ok(status === "published" ? (wasPublished ? "Perubahan disimpan" : "Artikel diterbitkan") : "Draft tersimpan");

    if (rebuildAfter.value && auth.can("site.rebuild") && build.enabled.value && (status === "published" || wasPublished)) {
      try {
        notify.info(await build.trigger(), "Build situs");
      } catch (e) {
        notify.err(e, "Build gagal dimulai");
      }
    }
    if (created) await router.replace(`/posts/${r.post.id}`);
  } catch (e) {
    notify.err(e);
  } finally {
    saving.value = false;
  }
}

// ---------- pindah halaman / tutup tab ----------
onBeforeRouteLeave(() => (dirty.value ? window.confirm("Ada perubahan yang belum disimpan. Tinggalkan halaman ini?") : true));
const beforeUnload = (e: BeforeUnloadEvent) => dirty.value && (e.preventDefault(), (e.returnValue = ""));
const onKey = (e: KeyboardEvent) => {
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") {
    e.preventDefault();
    if (canEdit.value) save(p.status === "published" && canPublish.value ? "published" : "draft");
  }
};
onMounted(() => {
  window.addEventListener("beforeunload", beforeUnload);
  window.addEventListener("keydown", onKey);
});
onBeforeUnmount(() => {
  window.removeEventListener("beforeunload", beforeUnload);
  window.removeEventListener("keydown", onKey);
});

function goSibling() {
  if (sibling.value) router.push(`/posts/${sibling.value.id}`);
  else if (lang.value === "en") router.push({ path: "/posts/new", query: { lang: "zh", key: pairKey.value } });
  else router.push({ path: "/posts/new", query: { lang: "en", key: p.translationKey || p.slug } });
}
const otherLang = computed(() => (lang.value === "en" ? "ZH" : "EN"));
const canPair = computed(() => Boolean(p.id) || (isNew.value && Boolean(p.slug)));
</script>

<template>
  <div v-if="loading" class="space-y-4"><Skeleton height="3rem" /><Skeleton height="30rem" /></div>

  <div v-else>
    <!-- Bar aksi -->
    <div class="sticky top-14 z-30 -mx-4 mb-5 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/80 bg-[var(--color-canvas)]/90 px-4 py-2.5 backdrop-blur lg:-mx-8 lg:px-8 2xl:-mx-12 2xl:px-12">
      <div class="flex min-w-0 items-center gap-2.5">
        <Button icon="pi pi-arrow-left" text rounded severity="secondary" aria-label="Kembali" @click="router.push('/posts')" />
        <Tag :value="lang.toUpperCase()" severity="secondary" />
        <Tag :value="p.status === 'published' ? 'Terbit' : 'Draft'" :severity="p.status === 'published' ? 'success' : 'warn'" />
        <span v-if="dirty" class="flex items-center gap-1.5 text-xs font-medium text-amber-600"><i class="pi pi-circle-fill text-[6px]" /> Belum disimpan</span>
        <Button v-if="canPair" :label="sibling ? `Edit versi ${otherLang}` : `Buat versi ${otherLang}`" :icon="sibling ? 'pi pi-link' : 'pi pi-plus'" text size="small" @click="goSibling" />
      </div>
      <div class="flex items-center gap-2">
        <a v-if="p.status === 'published' && p.id" :href="`/${lang}/blogs/${p.slug}/`" target="_blank" rel="noopener" class="mr-1 hidden text-[13px] font-semibold text-slate-500 hover:text-brand sm:inline"><i class="pi pi-external-link mr-1 text-xs" />Lihat di situs</a>
        <Button v-if="canEdit" label="Simpan draft" severity="secondary" outlined :loading="saving" :disabled="p.status === 'published' && !canPublish" @click="save('draft')" />
        <Button v-if="canEdit && canPublish" :label="p.status === 'published' ? 'Perbarui' : 'Terbitkan'" icon="pi pi-send" :loading="saving" @click="save('published')" />
      </div>
    </div>

    <Message v-if="!canEdit" severity="warn" :closable="false" class="mb-4"><span class="text-[13px]">Anda hanya bisa melihat artikel ini.</span></Message>
    <Message v-if="trBanner" severity="info" :closable="false" class="mb-4"><span class="text-[13px]"><b>Hasil terjemahan otomatis.</b> Periksa dan edit seperlunya (istilah, nama perusahaan), lalu simpan. Belum ada yang tersimpan sampai Anda menyimpan.</span></Message>
    <Message v-if="mdBanner" severity="warn" :closable="false" class="mb-4"><span class="text-[13px]">Artikel ini berformat Markdown lama. Isinya sudah dikonversi ke editor visual (tampilan sama) dan disimpan sebagai HTML saat Anda menyimpan.</span></Message>
    <Message v-if="noticeText" severity="warn" :closable="true" class="mb-4" @close="noticeText = ''"><span class="text-[13px]">{{ noticeText }}</span></Message>

    <div class="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_380px] 2xl:grid-cols-[minmax(0,1fr)_420px]">
      <!-- ============ Kolom utama ============ -->
      <div class="min-w-0 space-y-5">
        <section class="card card-pad">
          <label class="field-label" for="title">Judul</label>
          <InputText id="title" v-model="p.title" class="w-full !text-lg !font-bold" maxlength="200" :placeholder="lang === 'zh' ? '文章标题' : 'Judul artikel'" :disabled="!canEdit" />
          <p class="mt-1.5 text-xs font-semibold" :class="titleCount.ok ? 'text-emerald-600' : 'text-amber-600'">{{ titleCount.text }}</p>

          <div class="mt-4">
            <div class="mb-1.5 flex items-center justify-between">
              <label class="field-label !mb-0" for="slug">Slug URL &amp; nama file <span v-if="lang === 'zh'" class="ml-1 rounded bg-slate-100 px-1 normal-case">Mandarin</span></label>
              <Button label="Otomatis dari judul" icon="pi pi-refresh" size="small" text severity="secondary" :disabled="!canEdit" @click="regenSlug" />
            </div>
            <InputText id="slug" :model-value="p.slug" class="w-full !font-mono" maxlength="160" :placeholder="lang === 'zh' ? '印尼汉语人才' : 'judul-artikel'" :disabled="!canEdit" @update:model-value="onSlugInput" />
            <p class="mt-1.5 break-all text-xs text-slate-400">/{{ lang }}/blogs/{{ p.slug || "…" }}/</p>
            <p v-if="slugChanged" class="mt-1 text-xs font-semibold text-amber-600">Slug berubah: URL lama otomatis dialihkan (redirect 301) ke URL baru setelah situs dibangun ulang.</p>
          </div>
        </section>

        <RichEditor
          ref="editor"
          v-model="p.body"
          @request-image="openDialog('inline')"
          @image-files="(files: File[]) => openDialog('inline', files[0])"
          @notice="(m: string) => (noticeText = m)"
        />
        <p class="hint -mt-2 px-1">Tempel (Ctrl+V) langsung dari Word / Google Docs: format, warna, daftar, dan tabel ikut terbawa. Gambar otomatis jadi WebP di S3 dengan nama file sesuai judul.</p>
      </div>

      <!-- ============ Kolom samping ============ -->
      <aside class="min-w-0 space-y-5 xl:sticky xl:top-[7.4rem] xl:max-h-[calc(100vh-8.6rem)] xl:overflow-y-auto xl:pr-1">
        <section class="card card-pad">
          <h3 class="mb-3 text-sm font-bold text-slate-900">Publikasi</h3>
          <div class="grid grid-cols-2 gap-3">
            <div><label class="field-label">Tanggal terbit</label><InputText v-model="p.pubDate" type="date" class="w-full" :disabled="!canEdit" /></div>
            <div><label class="field-label">Penulis</label><InputText v-model="p.author" class="w-full" maxlength="100" :disabled="!canEdit" /></div>
          </div>
          <label v-if="auth.can('site.rebuild') && build.enabled.value" class="mt-4 flex cursor-pointer items-center gap-3 text-[13px] text-slate-600">
            <ToggleSwitch v-model="rebuildAfter" /> Bangun ulang situs setelah menyimpan
          </label>
        </section>

        <section v-if="lang === 'en'" class="card card-pad">
          <h3 class="mb-1 text-sm font-bold text-slate-900">Terjemahan Mandarin</h3>
          <p class="mb-3 text-xs text-slate-500">Judul, slug Mandarin, deskripsi, isi, dan kategori diterjemahkan. Hasilnya dibuka di form ZH dan bisa diedit.</p>
          <Button label="Terjemahkan ke Mandarin" icon="pi pi-language" class="w-full" severity="secondary" outlined :loading="translating" :disabled="!auth.can('ai.use') || !canEdit" @click="startTranslate" />
          <p v-if="!auth.can('ai.use')" class="hint mt-2">Peran Anda belum punya izin memakai AI.</p>
        </section>

        <section class="card card-pad">
          <div class="mb-1.5 flex items-center justify-between">
            <h3 class="text-sm font-bold text-slate-900">Meta description</h3>
            <div class="flex gap-1">
              <Button label="Otomatis" icon="pi pi-refresh" size="small" text severity="secondary" :disabled="!canEdit" @click="forceAutoDesc" />
              <Button v-if="auth.can('ai.use')" label="AI" icon="pi pi-sparkles" size="small" text severity="secondary" :loading="aiBusy" :disabled="!canEdit" @click="aiDescription" />
            </div>
          </div>
          <Textarea :model-value="p.description" rows="4" class="w-full" maxlength="300" :disabled="!canEdit" @update:model-value="onDescInput" />
          <p class="mt-1.5 text-xs font-semibold" :class="descCount.ok ? 'text-emerald-600' : 'text-amber-600'">{{ descCount.text }}</p>
          <div class="mt-4 rounded-xl bg-slate-50 p-4 ring-1 ring-slate-100">
            <p class="truncate text-[11px] text-emerald-700">{{ siteHost }} › {{ lang }} › blogs › {{ p.slug || "…" }}</p>
            <p class="mt-0.5 line-clamp-2 text-[16px] leading-snug text-blue-700">{{ p.title || "Judul artikel" }}</p>
            <p class="mt-1 line-clamp-3 text-[13px] text-slate-600">{{ p.description || "Deskripsi artikel akan tampil di sini." }}</p>
          </div>
        </section>

        <section class="card card-pad">
          <h3 class="mb-3 text-sm font-bold text-slate-900">Kategori</h3>
          <MultiSelect v-model="p.tags" :options="catOptions" display="chip" filter placeholder="Pilih kategori" class="w-full" :max-selected-labels="4" :disabled="!canEdit" />
          <p class="hint mt-1.5">Kategori pertama = kategori utama (tampil di kartu &amp; breadcrumb).</p>
          <div class="mt-3 flex gap-2">
            <InputText v-model="newCategory" class="min-w-0 flex-1" placeholder="Kategori baru…" maxlength="40" :disabled="!canEdit" @keydown.enter.prevent="addCategory" />
            <Button label="Simpan" severity="secondary" outlined :disabled="!canEdit" @click="addCategory" />
          </div>
        </section>

        <section class="card card-pad">
          <h3 class="mb-3 text-sm font-bold text-slate-900">Gambar sampul</h3>
          <div v-if="p.coverUrl" class="mb-3 overflow-hidden rounded-xl ring-1 ring-slate-200"><img :src="p.coverUrl" alt="" class="aspect-[16/9] w-full object-cover" /></div>
          <div class="flex gap-2">
            <Button :label="p.coverUrl ? 'Ganti' : 'Pilih / unggah'" icon="pi pi-image" size="small" severity="secondary" outlined :disabled="!canEdit" @click="openDialog('cover')" />
            <Button v-if="p.coverUrl" label="Hapus" icon="pi pi-trash" size="small" severity="danger" text :disabled="!canEdit" @click="Object.assign(p, { coverUrl: '', coverSrcset: '', coverOgUrl: '' })" />
          </div>
          <label class="field-label mt-4">Alt text sampul (wajib untuk SEO)</label>
          <InputText v-model="p.coverAlt" class="w-full" maxlength="200" placeholder="Deskripsikan isi gambar" :disabled="!canEdit" />
        </section>

        <section class="card card-pad">
          <h3 class="mb-3 text-sm font-bold text-slate-900">Gambar OG (media sosial)</h3>
          <div class="overflow-hidden rounded-xl bg-slate-100 ring-1 ring-slate-200">
            <img v-if="ogPreview" :src="ogPreview" alt="" class="aspect-[1200/630] w-full object-cover" />
            <p v-else class="flex aspect-[1200/630] items-center justify-center px-4 text-center text-xs text-slate-400">Belum ada gambar sampul / OG</p>
          </div>
          <p class="mt-2 text-xs font-semibold text-slate-500">{{ p.ogUrl ? "Memakai gambar OG khusus." : p.coverUrl ? "Otomatis dari sampul (dipotong 1200×630)." : "Unggah sampul atau gambar OG." }}</p>
          <div class="mt-3 flex gap-2">
            <Button label="Unggah gambar OG" icon="pi pi-upload" size="small" severity="secondary" outlined :disabled="!canEdit" @click="openDialog('og')" />
            <Button v-if="p.ogUrl" label="Otomatis" size="small" text severity="secondary" :disabled="!canEdit" @click="p.ogUrl = ''" />
          </div>
          <p class="hint mt-2">Ukuran ideal 1200×630 px; dipotong otomatis. Kosongkan agar memakai sampul.</p>
        </section>

        <section class="card card-pad">
          <div class="mb-3 flex items-center justify-between">
            <h3 class="text-sm font-bold text-slate-900">Checklist SEO</h3>
            <Tag :value="`${score}/${checklist.length}`" :severity="score >= checklist.length - 1 ? 'success' : score >= 6 ? 'warn' : 'danger'" />
          </div>
          <ProgressBar :value="Math.round((score / checklist.length) * 100)" :show-value="false" class="mb-3 !h-1.5" />
          <ul class="space-y-1.5 text-[13px]">
            <li v-for="([ok, text], i) in checklist" :key="i" class="flex gap-2" :class="ok ? 'font-medium text-slate-700' : 'text-slate-400'">
              <i class="pi mt-0.5 text-xs" :class="ok ? 'pi-check-circle text-emerald-500' : 'pi-circle'" />{{ text }}
            </li>
          </ul>
        </section>
      </aside>
    </div>

    <MediaDialog v-model:visible="dlg.visible" :mode="dlg.mode" :base-slug="baseSlug" :default-alt="dlg.mode === 'cover' ? p.coverAlt : ''" :initial-file="dlg.file" @pick="onPick" />
  </div>
</template>
