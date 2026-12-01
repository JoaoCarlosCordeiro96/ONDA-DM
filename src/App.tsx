import { useEffect, useState, type FormEvent } from 'react'
import { BookOpen, ListMusic, ShieldCheck, Wifi, Music2, ArrowRight, LogOut } from 'lucide-react'
import { supabase } from './lib/supabase'
import type { Session } from '@supabase/supabase-js'

type Profile = { email: string; role: string; status: string }

export default function App() {
  const [session, setSession] = useState<Session | null>(null)
  const [profile, setProfile] = useState<Profile | null>(null)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [mode, setMode] = useState<'login' | 'signup'>('login')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [notice, setNotice] = useState('')

  useEffect(() => {
    let active = true
    supabase.auth.getSession().then(({ data }) => {
      if (active) {
        setSession(data.session)
        setLoading(false)
      }
    })
    const { data: listener } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession)
    })
    return () => {
      active = false
      listener.subscription.unsubscribe()
    }
  }, [])

  useEffect(() => {
    let active = true
    async function loadProfile() {
      if (!session?.user) { setProfile(null); return }
      const { data, error } = await supabase
        .from('profiles')
        .select('email, role, status')
        .eq('id', session.user.id)
        .maybeSingle()
      if (!active) return
      if (error) setNotice('Seu login foi reconhecido, mas não conseguimos consultar seu perfil. Verifique as políticas de acesso da tabela profiles.')
      else if (data) setProfile(data as Profile)
      else setNotice('Login realizado. Seu perfil ainda não foi criado no banco.')
    }
    loadProfile()
    return () => { active = false }
  }, [session])

  async function submitAuth(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setBusy(true)
    setNotice('')
    try {
      if (mode === 'signup') {
        const { error } = await supabase.auth.signUp({ email, password })
        if (error) throw error
        setNotice('Cadastro enviado! Confirme seu e-mail. Seu acesso ficará pendente até a aprovação de um administrador.')
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email, password })
        if (error) throw error
      }
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Não foi possível concluir a operação.')
    } finally {
      setBusy(false)
    }
  }

  async function googleLogin() {
    setBusy(true)
    setNotice('')
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: window.location.origin },
    })
    if (error) { setNotice(error.message); setBusy(false) }
  }

  async function logout() {
    await supabase.auth.signOut()
    setProfile(null)
    setNotice('')
  }

  const areas = [
    { icon: BookOpen, title: 'Biblioteca', description: 'Encontre músicas, consulte tonalidades, BPM e mapas musicais.' },
    { icon: ListMusic, title: 'Meus setlists', description: 'Monte repertórios e organize a sequência das músicas.' },
    { icon: ShieldCheck, title: 'Administração', description: 'Gerencie acessos e aprovações de usuários.' },
  ]

  if (loading) return <main className="app-shell"><p className="loading">Carregando ONDA DM...</p></main>

  return (
    <main className="app-shell">
      <header className="topbar">
        <a className="brand" href="/" aria-label="ONDA DM início">
          <span className="brand-mark"><Music2 size={19} /></span>
          <span>ONDA <strong>DM</strong></span>
        </a>
        <span className="connection"><Wifi size={14} /> Acesso pela web</span>
      </header>

      {!session ? (
        <section className="auth-layout">
          <div className="welcome auth-welcome">
            <p className="eyebrow">GESTÃO MUSICAL</p>
            <h1>Seu repertório.<br /><span>Em perfeita sintonia.</span></h1>
            <p className="intro">Biblioteca compartilhada, mapas musicais e setlists em um só lugar.</p>
          </div>
          <section className="auth-card">
            <div className="auth-tabs">
              <button className={mode === 'login' ? 'tab active' : 'tab'} onClick={() => { setMode('login'); setNotice('') }}>Entrar</button>
              <button className={mode === 'signup' ? 'tab active' : 'tab'} onClick={() => { setMode('signup'); setNotice('') }}>Criar conta</button>
            </div>
            <h2>{mode === 'login' ? 'Bem-vindo de volta' : 'Solicitar acesso'}</h2>
            <p className="form-hint">{mode === 'login' ? 'Entre com seu e-mail e senha.' : 'Novos cadastros precisam ser aprovados por um administrador.'}</p>
            <form onSubmit={submitAuth}>
              <label htmlFor="email">E-mail</label>
              <input id="email" type="email" autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} required />
              <label htmlFor="password">Senha</label>
              <input id="password" type="password" autoComplete={mode === 'login' ? 'current-password' : 'new-password'} minLength={6} value={password} onChange={e => setPassword(e.target.value)} required />
              <button className="primary-button" type="submit" disabled={busy}>{busy ? 'Aguarde...' : mode === 'login' ? 'Entrar' : 'Criar cadastro'} <ArrowRight size={16} /></button>
            </form>
            <div className="or-divider"><span>ou</span></div>
            <button className="google-button" type="button" onClick={googleLogin} disabled={busy}>
              <span className="google-g">G</span> Continuar com Google
            </button>
            {notice && <p className="notice" role="status">{notice}</p>}
          </section>
        </section>
      ) : (
        <section className="dashboard">
          <div className="dashboard-heading">
            <div><p className="eyebrow">ÁREA DO USUÁRIO</p><h1>Olá! <span>Bem-vindo ao ONDA DM.</span></h1></div>
            <button className="logout-button" onClick={logout}><LogOut size={16} /> Sair</button>
          </div>
          {profile?.status === 'approved' || profile?.status === 'active' ? (
            <>
              <p className="intro">Seu acesso está liberado.</p>
              <section className="areas">{areas.filter((_, i) => i !== 2 || profile.role === 'admin').map(({ icon: Icon, title, description }) => (
                <article className="area-card" key={title}><div className="card-icon"><Icon size={21} /></div><div className="card-copy"><h2>{title}</h2><p>{description}</p><span className="status">Em construção</span></div></article>
              ))}</section>
            </>
          ) : (
            <div className="pending-card"><ShieldCheck size={28} /><h2>Cadastro recebido</h2><p>Seu usuário está aguardando aprovação de um administrador. Assim que o acesso for liberado, você poderá entrar na biblioteca e criar seus setlists.</p><span className="status">Status: {profile?.status ?? 'aguardando confirmação do perfil'}</span></div>
          )}
          {notice && <p className="notice">{notice}</p>}
        </section>
      )}
      <footer className="footer"><span className="footer-dot" /> ONDA DM <span>•</span> Primeira versão em desenvolvimento</footer>
    </main>
  )
}
