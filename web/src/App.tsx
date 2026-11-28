import { Navigate, Route, Routes } from 'react-router-dom'
import RequireAuth from './components/RequireAuth'
import Layout from './components/Layout'
import Login from './pages/Login'
import ProjectList from './pages/ProjectList'
import ProjectLayout from './pages/project/ProjectLayout'
import Overview from './pages/project/Overview'
import Placeholder from './pages/Placeholder'

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />

      <Route element={<RequireAuth />}>
        <Route element={<Layout />}>
          <Route index element={<Navigate to="/proyek" replace />} />
          <Route path="/proyek" element={<ProjectList />} />
          <Route path="/proyek/:id" element={<ProjectLayout />}>
            <Route index element={<Overview />} />
            <Route path="mom" element={<Placeholder title="Meeting Notes" note="Daftar MoM + status Draf / Perlu review / Terbit." />} />
            <Route path="mom/baru" element={<Placeholder title="Buat MoM" note="Editor MoM + panel review AI (lihat docs/mockup.html)." />} />
            <Route path="mom/:momId" element={<Placeholder title="Detail MoM" note="Editor MoM + panel review AI." />} />
            <Route path="keputusan" element={<Placeholder title="Decision History" note="Timeline keputusan terverifikasi, yang digantikan dicoret." />} />
            <Route path="cari" element={<Placeholder title="Knowledge Search" note="Full-text search di MoM dan keputusan." />} />
            <Route path="handover" element={<Placeholder title="Handover" note="Segera hadir (Fase 2)." />} />
          </Route>
          <Route path="/panduan" element={<Placeholder title="Panduan" note="Cara menulis MoM yang baik." />} />
        </Route>
      </Route>

      <Route path="*" element={<Navigate to="/proyek" replace />} />
    </Routes>
  )
}
