import { BookOpen, ListMusic, ShieldCheck, Wifi, Music2, ArrowUpRight } from 'lucide-react'

const areas = [
  { icon: BookOpen, title: 'Biblioteca', description: 'Encontre músicas, consulte tonalidades, BPM e mapas musicais.', status: 'Em construção' },
  { icon: ListMusic, title: 'Meus setlists', description: 'Monte repertórios e organize a sequência das músicas.', status: 'Em construção' },
  { icon: ShieldCheck, title: 'Administração', description: 'Gerencie acessos e aprovações de usuários.', status: 'Área administrativa' },
]

export default function App() {
  return (
    <main className="app-shell">
      <header className="topbar">
        <a className="brand" href="/" aria-label="ONDA DM início">
          <span className="brand-mark"><Music2 size={19} /></span>
          <span>ONDA <strong>DM</strong></span>
        </a>
        <span className="connection"><Wifi size={14} /> Preparado para uso offline</span>
      </header>
      <section className="welcome">
        <p className="eyebrow">GESTÃO MUSICAL</p>
        <h1>Seu repertório.<br /><span>Em perfeita sintonia.</span></h1>
        <p className="intro">Biblioteca compartilhada, mapas musicais e setlists em um só lugar.</p>
      </section>
      <section className="areas" aria-label="Áreas do aplicativo">
        {areas.map(({ icon: Icon, title, description, status }) => (
          <article className="area-card" key={title}>
            <div className="card-icon"><Icon size={21} /></div>
            <div className="card-copy">
              <div className="card-heading"><h2>{title}</h2><ArrowUpRight size={17} className="arrow" /></div>
              <p>{description}</p>
              <span className="status">{status}</span>
            </div>
          </article>
        ))}
      </section>
      <footer className="footer"><span className="footer-dot" /> ONDA DM <span>•</span> Primeira versão em desenvolvimento</footer>
    </main>
  )
}
