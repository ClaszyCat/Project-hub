import type { ReactNode } from 'react'
import { useMe } from '../api/hooks'
import { Card } from '../components/ui'
import { roleMeta, seesAllProjects } from '../lib/roles'

/** Panduan penggunaan Project Hub. Isi mengikuti fitur yang ada; perbarui kalau alurnya berubah. */
const SECTIONS: { id: string; title: string; who?: string; body: ReactNode }[] = [
  {
    id: 'mulai',
    title: 'Mulai',
    body: (
      <>
        <p>Akun dibuat oleh Admin. Anda menerima email kantor dan password sementara.</p>
        <Steps items={[
          'Masuk dengan email @dipainhouse.com dan password sementara.',
          'Saat pertama masuk, Anda diminta membuat password baru.',
          'Buka Profil (foto di kanan atas) untuk mengganti foto dan password.',
        ]} />
        <p>Lupa password? Minta Admin melakukan reset. Anda akan mendapat password sementara baru.</p>
      </>
    ),
  },
  {
    id: 'akses',
    title: 'Siapa melihat apa',
    body: (
      <>
        <ul className="guide-list">
          <li><b>Admin, PM, dan BOD</b> melihat semua proyek.</li>
          <li><b>Divisi lain</b> (FED, UI/UX, GD, MG, 3D, BD, HR, SOSMED) hanya melihat proyek tempat mereka menjadi anggota.</li>
        </ul>
        <p>Di dalam proyek ada dua peran:</p>
        <ul className="guide-list">
          <li><b>PM pengelola</b>: membuat, mengedit, menerbitkan, dan menghapus MoM; mengelola anggota.</li>
          <li><b>Anggota</b>: membaca proyek, menambah link file, dan mencentang action item miliknya.</li>
        </ul>
        <p>Visibilitas proyek: <b>Internal</b> (semua karyawan bisa membaca), <b>Restricted</b> dan <b>Client</b> (hanya anggota proyek). Proyek Client mencantumkan nama client.</p>
      </>
    ),
  },
  {
    id: 'proyek',
    title: 'Proyek',
    body: (
      <>
        <p>Halaman <b>Proyek</b> berisi semua proyek yang bisa Anda buka. Tiap proyek punya tiga tab:</p>
        <ul className="guide-list">
          <li><b>Overview</b>: deskripsi, layanan, referensi dokumen (Notion, Drive, Figma), anggota, dan action item.</li>
          <li><b>Meeting Notes</b> (di HP: MoM): semua Minutes of Meeting proyek.</li>
          <li><b>Decision History</b> (di HP: Decision): riwayat keputusan yang sudah diterbitkan, bisa dicari.</li>
        </ul>
        <Shot name="proyek" alt="Halaman proyek: judul, status, tombol Kelola anggota, Edit proyek, Buat MoM, dan tab Overview, Meeting Notes, Decision History" />
        <p>Action item berasal dari Scope of Work di MoM. Centang kalau tugas Anda selesai; PM juga bisa mencentang.</p>
      </>
    ),
  },
  {
    id: 'anggota',
    title: 'Membuat proyek & mengatur anggota',
    who: 'Admin & PM',
    body: (
      <>
        <Steps items={[
          'Di halaman Proyek, klik Buat proyek. Isi nama, visibilitas, deskripsi, status, dan layanan.',
          'Buka proyek, klik Kelola anggota.',
          'Di Tambah anggota, centang beberapa karyawan sekaligus lalu klik Tambah. Semua masuk sebagai Anggota.',
          'Ganti peran (PM pengelola / Anggota) atau keluarkan anggota langsung dari daftar.',
        ]} />
        <Shot name="anggota" narrow alt="Kelola anggota: dua karyawan dicentang, tombol Tambah (2)" />
      </>
    ),
  },
  {
    id: 'mom',
    title: 'Membuat MoM dengan AI',
    who: 'PM pengelola',
    body: (
      <>
        <Steps items={[
          'Buka tab Meeting Notes, klik Buat MoM.',
          'Tempel transkrip atau ringkasan Fathom di kolom Transkrip Fathom.',
          'Klik Analisis dengan AI. Biasanya selesai dalam 15–60 detik.',
          'Review saran AI di panel kanan (lihat bagian berikut).',
          'Periksa form: judul, Scope of Work (PIC & tenggat), rekaman Fathom, file tambahan, dan catatan.',
          'Klik Simpan. MoM langsung terbit dan action item dibuat dari Scope of Work.',
        ]} />
        <Shot name="mom" alt="Editor MoM: transkrip Fathom dan form di kiri, panel Review hasil AI di kanan" />
        <p>Tanpa transkrip pun MoM bisa diisi manual. PIC boleh orang di luar anggota proyek; namanya diberi label <i>tamu</i>.</p>
      </>
    ),
  },
  {
    id: 'review',
    title: 'Review hasil AI',
    who: 'PM pengelola',
    body: (
      <>
        <p>Setiap saran tampil sebagai kartu dengan kutipan transkrip. Cocokkan dengan isi meeting, lalu pilih:</p>
        <ul className="guide-list">
          <li><b>Setujui</b>: saran masuk ke form MoM.</li>
          <li><b>Edit</b>: ubah dulu (judul, alasan, PIC, tenggat), lalu setujui.</li>
          <li><b>Tolak</b>: saran dibuang. <b>Batalkan</b> mengembalikan keputusan Anda.</li>
        </ul>
        <Shot name="review" narrow alt="Kartu saran AI dengan kutipan transkrip dan tombol Setujui, Edit, Tolak" />
        <p>Ke mana saran masuk:</p>
        <ul className="guide-list">
          <li><b>Action item</b> dan task yang terlewat: Scope of Work.</li>
          <li><b>Keputusan</b> dan hal yang dibahas tapi belum tercatat: Catatan.</li>
          <li><b>File / link</b>: File tambahan.</li>
        </ul>
        <p>Bagian <b>Perlu perhatian</b> berisi hal yang sebaiknya dicek dulu: task tanpa tenggat, keputusan tanpa alasan, keputusan yang bertentangan dengan keputusan lama, dan hal yang dibahas di transkrip tapi belum ada di MoM.</p>
        <p>AI hanya menyarankan. Tidak ada yang masuk ke MoM tanpa persetujuan Anda.</p>
      </>
    ),
  },
  {
    id: 'bagikan',
    title: 'Membagikan MoM',
    body: (
      <>
        <Steps items={[
          'Buka MoM, klik Bagikan.',
          'Periksa pesan. Perubahan di sini tidak mengubah MoM.',
          'Klik Kirim ke Telegram lalu pilih chat, atau Salin untuk ditempel di WhatsApp.',
        ]} />
        <Shot name="bagikan" narrow alt="Bagikan MoM: preview pesan dengan Scope of Work per PIC, tombol Salin dan Kirim ke Telegram" />
        <p>Link foto/PDF di pesan hanya bisa dibuka anggota yang sudah masuk ke Project Hub.</p>
      </>
    ),
  },
  {
    id: 'mom-baik',
    title: 'Menulis MoM yang baik',
    body: (
      <>
      <Compare
        bad={['Judul: Impromptu Google Meet Meeting', 'Lintang: homepage', 'Font diganti']}
        good={['Judul: Feedback Client Reveal: 4 Konsep Homepage', 'Lintang: buat 1 konsep homepage baru (tenggat 5 Des)', 'Font utama diganti ke Inter. Alasan: lebih terbaca di mobile']}
      />
      <ul className="guide-list">
        <li><b>Judul</b> menyebut topik utama, mis. “Feedback Client Card Intelligence”, bukan “Impromptu Google Meet Meeting”.</li>
        <li><b>Satu baris satu task</b>, dengan satu PIC. Tulis sebagai pekerjaan yang bisa dicek, mis. “Ekspor desain Homepage ke PDF”.</li>
        <li><b>Selalu isi tenggat.</b> Task tanpa tenggat mudah terlupa.</li>
        <li><b>Tulis alasan keputusan.</b> Orang yang bergabung belakangan perlu tahu kenapa, bukan hanya apa.</li>
        <li><b>Lampirkan sumber</b>: rekaman Fathom dan link Figma/Notion/Drive yang dibahas.</li>
        <li><b>Terbitkan di hari yang sama</b> selagi isi meeting masih segar.</li>
      </ul>
      </>
    ),
  },
  {
    id: 'cari',
    title: 'Mencari',
    body: (
      <>
        <p>Tekan <Kbd>Ctrl</Kbd> + <Kbd>K</Kbd> (atau klik kolom cari di atas) untuk mencari proyek, MoM, dan keputusan. Di tab Decision History, kolom cari hanya mencari keputusan di proyek itu.</p>
        <Shot name="cari" narrow alt="Kotak pencarian Ctrl K dengan hasil MoM dan keputusan" />
      </>
    ),
  },
]

export default function Guide() {
  const { data: me } = useMe()
  const manages = me && seesAllProjects(me.role) && me.role !== 'bod'

  return (
    <>
      <div className="mb-6">
        <div className="eyebrow">Panduan</div>
        <h1 className="page-title">Cara memakai Project Hub</h1>
        <p className="max-w-2xl text-ink2">
          Project Hub menyimpan proyek, MoM, keputusan, dan action item tim di satu tempat.
          {me && <> Anda masuk sebagai <b className="font-medium text-ink">{roleMeta[me.role]?.label ?? me.role}</b>
            {manages ? '; semua bagian di bawah berlaku untuk Anda.' : '; bagian bertanda Admin/PM hanya untuk pengelola proyek.'}</>}
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-[220px_minmax(0,1fr)]">
        <nav aria-label="Isi panduan" className="hidden lg:block">
          <ul className="sticky top-24 space-y-0.5 text-[13.5px]">
            {SECTIONS.map((s) => (
              <li key={s.id}>
                <a href={`#${s.id}`} className="block rounded-xl px-3 py-1.5 text-ink2 hover:bg-soft hover:text-ink">{s.title}</a>
              </li>
            ))}
          </ul>
        </nav>

        <div className="flex min-w-0 flex-col gap-4">
          {SECTIONS.map((s, i) => (
            <Card key={s.id} id={s.id} className="scroll-mt-24 px-5 py-5 sm:px-7 sm:py-6">
              <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-1.5">
                <h2 className="text-[17px] font-semibold tracking-tight">
                  <span className="mr-2 text-ink3">{i + 1}.</span>{s.title}
                </h2>
                {s.who && <span className="rounded-full bg-soft px-2.5 py-0.5 text-[12px] text-ink2">{s.who}</span>}
              </div>
              <div className="guide-body">{s.body}</div>
            </Card>
          ))}
        </div>
      </div>
    </>
  )
}

function Steps({ items }: { items: string[] }) {
  return (
    <ol className="guide-steps">
      {items.map((t, i) => (
        <li key={i}><span aria-hidden className="guide-step-n">{i + 1}</span><span>{t}</span></li>
      ))}
    </ol>
  )
}

/** Screenshot app; versi light/dark mengikuti tema (public/guide/{name}-light|dark.webp). Klik untuk ukuran penuh. */
function Shot({ name, alt, narrow }: { name: string; alt: string; narrow?: boolean }) {
  return (
    <figure className={`my-1 ${narrow ? 'max-w-[520px]' : ''}`}>
      {(['light', 'dark'] as const).map((t) => (
        <a key={t} href={`/guide/${name}-${t}.webp`} target="_blank" rel="noreferrer" className={`logo-${t} overflow-hidden rounded-2xl border border-line`}>
          <img src={`/guide/${name}-${t}.webp`} alt={alt} loading="lazy" decoding="async" className="block h-auto w-full" />
        </a>
      ))}
      <figcaption className="mt-1.5 text-[12px] text-ink3">{alt}</figcaption>
    </figure>
  )
}

/** Contoh MoM kurang jelas vs jelas. */
function Compare({ bad, good }: { bad: string[]; good: string[] }) {
  const col = (title: string, lines: string[], tone: string, mark: string) => (
    <div className={`rounded-2xl px-4 py-3 ${tone}`}>
      <div className="mb-1.5 text-[12px] font-semibold uppercase tracking-[0.12em]">{mark} {title}</div>
      {lines.map((l) => <div key={l} className="text-[13px] leading-relaxed text-ink">{l}</div>)}
    </div>
  )
  return (
    <div className="grid gap-2.5 sm:grid-cols-2">
      {col('Kurang jelas', bad, 'bg-badbg text-bad', '✕')}
      {col('Jelas', good, 'bg-okbg text-ok', '✓')}
    </div>
  )
}

function Kbd({ children }: { children: ReactNode }) {
  return <kbd className="rounded-md border border-line bg-soft px-1.5 py-0.5 font-sans text-[12px]">{children}</kbd>
}
