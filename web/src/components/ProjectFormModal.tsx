import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { useCreateProject, useLookups, useUpdateProject } from '../api/hooks'
import type { ProjectDetail, ProjectStatus, Visibility } from '../api/types'
import Modal, { Field, fieldClass } from './Modal'
import { Button, ErrorBox } from './ui'

/** Tanpa `project` = buat proyek baru; dengan `project` = edit. */
export default function ProjectFormModal({
  open, onClose, project,
}: {
  open: boolean
  onClose: () => void
  project?: ProjectDetail
}) {
  return (
    <Modal open={open} onClose={onClose} title={project ? 'Edit proyek' : 'Buat proyek'}>
      {/* key: form di-reset tiap kali modal dibuka */}
      {open && <ProjectForm key={project?.id ?? 'new'} project={project} onDone={onClose} />}
    </Modal>
  )
}

function ProjectForm({ project, onDone }: { project?: ProjectDetail; onDone: () => void }) {
  const navigate = useNavigate()
  const { data: lookups } = useLookups()
  const create = useCreateProject()
  const update = useUpdateProject(project?.id ?? '')
  const mutation = project ? update : create

  const [name, setName] = useState(project?.name ?? '')
  const [client, setClient] = useState(project?.client ?? '')
  const [description, setDescription] = useState(project?.description ?? '')
  const [status, setStatus] = useState<ProjectStatus>(project?.status ?? 'aktif')
  const [visibility, setVisibility] = useState<Visibility>(project?.visibility ?? 'internal')
  const [services, setServices] = useState<string[]>(project?.services ?? [])

  const toggleService = (s: string) =>
    setServices((cur) => (cur.includes(s) ? cur.filter((x) => x !== s) : [...cur, s]))

  const submit = (e: FormEvent) => {
    e.preventDefault()
    const body = { name, client, description, status, visibility, services }
    if (project) {
      update.mutate(body, { onSuccess: onDone })
    } else {
      create.mutate(body, {
        onSuccess: (r) => {
          onDone()
          navigate(`/proyek/${r.id}`)
        },
      })
    }
  }

  return (
    <form onSubmit={submit}>
      <Field label="Nama proyek">
        <input className={fieldClass} value={name} onChange={(e) => setName(e.target.value)} required autoFocus />
      </Field>
      <Field label="Klien">
        <input
          className={fieldClass}
          list="client-options"
          value={client}
          onChange={(e) => setClient(e.target.value)}
          placeholder="Pilih atau ketik nama klien baru"
          required
        />
        <datalist id="client-options">
          {lookups?.clients.map((c) => <option key={c} value={c} />)}
        </datalist>
      </Field>
      <Field label="Deskripsi">
        <textarea
          className={`${fieldClass} min-h-[90px] resize-y`}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
        />
      </Field>

      <div className="grid grid-cols-1 items-start gap-x-4 sm:grid-cols-2">
        <Field label="Status">
          <select className={fieldClass} value={status} onChange={(e) => setStatus(e.target.value as ProjectStatus)}>
            <option value="aktif">Aktif</option>
            <option value="selesai">Selesai</option>
            <option value="ditunda">Ditunda</option>
          </select>
        </Field>
        <Field label="Visibilitas">
          <select className={fieldClass} value={visibility} onChange={(e) => setVisibility(e.target.value as Visibility)}>
            <option value="internal">Internal</option>
            <option value="restricted">Restricted</option>
          </select>
          <span className="mt-1.5 block text-[12px] text-ink3">
            {visibility === 'internal' ? 'Semua karyawan bisa membaca' : 'Hanya anggota proyek yang bisa melihat'}
          </span>
        </Field>
      </div>

      <div className="mb-5">
        <span className="mb-1.5 block text-[13px] font-medium text-ink2">Layanan</span>
        <div className="flex flex-wrap gap-2">
          {/* Layanan aktif + layanan lama proyek ini yang sudah diarsipkan Admin (supaya tidak hilang diam-diam) */}
          {[...(lookups?.services ?? []), ...(project?.services ?? []).filter((x) => !lookups?.services.includes(x))].map((s) => {
            const on = services.includes(s)
            return (
              <button
                type="button"
                key={s}
                onClick={() => toggleService(s)}
                aria-pressed={on}
                className={`rounded-full border px-[15px] py-[7px] text-[13.5px] font-medium ${
                  on ? 'border-ink bg-ink text-bg' : 'border-line bg-soft text-ink'
                }`}
              >
                {s}
              </button>
            )
          })}
        </div>
      </div>

      {mutation.error && <div className="mb-4"><ErrorBox message={mutation.error.message} /></div>}

      <div className="flex justify-end gap-2.5">
        <Button type="button" onClick={onDone}>Batal</Button>
        <Button type="submit" variant="dark" disabled={mutation.isPending}>
          {mutation.isPending ? 'Menyimpan…' : project ? 'Simpan' : 'Buat proyek'}
        </Button>
      </div>
      {!project && (
        <p className="mt-4 text-[12.5px] text-ink2">Anda otomatis menjadi PM pengelola proyek ini.</p>
      )}
    </form>
  )
}
