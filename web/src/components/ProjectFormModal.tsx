import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { useCreateProject, useLookups, useUpdateProject } from '../api/hooks'
import { statusLabel } from '../lib/format'
import type { ProjectDetail, ProjectStatus, Visibility } from '../api/types'
import Modal, { Field, fieldClass } from './Modal'
import { Button, ErrorBox } from './ui'
import Dropdown from './Dropdown'
import { VISIBILITIES, VisibilityIcon, visibilityMeta } from '../lib/visibility'

const STATUSES: ProjectStatus[] = ['aktif', 'selesai', 'ditunda']
const statusDot: Record<ProjectStatus, string> = { aktif: 'bg-ok', selesai: 'bg-info', ditunda: 'bg-warn' }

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
    // Client hanya dikirim untuk proyek Client
    const body = { name, client: visibility === 'client' ? client : '', description, status, visibility, services }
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
      <Field label="Visibilitas">
        <Dropdown
          label="Visibilitas"
          value={visibility}
          onChange={setVisibility}
          options={VISIBILITIES.map((v) => ({ value: v, label: visibilityMeta[v].label, hint: visibilityMeta[v].hint, icon: <VisibilityIcon v={v} size={15} /> }))}
        />
      </Field>
      {visibility === 'client' && (
        <Field label="Client">
          <input
            className={fieldClass}
            value={client}
            onChange={(e) => setClient(e.target.value)}
            placeholder="Nama client"
            autoComplete="off"
            required
          />
        </Field>
      )}
      <Field label="Deskripsi">
        <textarea
          className={`${fieldClass} min-h-[90px] resize-y`}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
        />
      </Field>

      <Field label="Status">
        <Dropdown
          label="Status"
          value={status}
          onChange={setStatus}
          options={STATUSES.map((s) => ({ value: s, label: statusLabel[s], icon: <span className={`my-[5px] block h-2 w-2 rounded-full ${statusDot[s]}`} /> }))}
        />
      </Field>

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
