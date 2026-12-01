import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { BookOpen, ListMusic, ShieldCheck, Wifi, Music2, ArrowRight, LogOut, Plus, Search, Pencil, Trash2, X, Play, Music, Save, ChevronRight } from 'lucide-react'
import { supabase } from './lib/supabase'
import type { Session } from '@supabase/supabase-js'

type Profile = { email: string; role: string; status: string }
type Song = { id: string; title: string; artist: string; reference_version: string | null; youtube_url: string | null; original_key: string | null; original_bpm: number | null }
type Section = { id: string; song_id: string; section_type: string; section_number: number; position: number; notes: string | null }
type Setlist = { id: string; title: string; event_date: string | null; created_at: string }
const SECTION_TYPES = ['Introdução','Estrofe','Pré-refrão','Refrão','Pós-refrão','Ponte','Interlúdio','Solo','Final']
const EMPTY_FORM = { title:'', artist:'', reference_version:'', youtube_url:'', original_key:'', original_bpm:'' }

export default function App() {
  const [session,setSession]=useState<Session|null>(null)
  const [profile,setProfile]=useState<Profile|null>(null)
  const [loading,setLoading]=useState(true)
  const [busy,setBusy]=useState(false)
  const [mode,setMode]=useState<'login'|'signup'>('login')
  const [email,setEmail]=useState('')
  const [password,setPassword]=useState('')
  const [notice,setNotice]=useState('')
  const [songs,setSongs]=useState<Song[]>([])
  const [setlists,setSetlists]=useState<Setlist[]>([])
  const [page,setPage]=useState<'library'|'setlists'>('library')
  const [setlistModal,setSetlistModal]=useState(false)
  const [setlistTitle,setSetlistTitle]=useState('')
  const [setlistDate,setSetlistDate]=useState('')
  const [sections,setSections]=useState<Section[]>([])
  const [selected,setSelected]=useState<string|null>(null)
  const [search,setSearch]=useState('')
  const [keyFilter,setKeyFilter]=useState('')
  const [bpmFilter,setBpmFilter]=useState('')
  const [editing,setEditing]=useState<Song|null>(null)
  const [modalOpen,setModalOpen]=useState(false)
  const [form,setForm]=useState(EMPTY_FORM)
  const [sectionType,setSectionType]=useState(SECTION_TYPES[0])
  const [sectionNotes,setSectionNotes]=useState('')
  const [sectionNumber,setSectionNumber]=useState('')

  useEffect(()=>{let active=true
    supabase.auth.getSession().then(({data})=>{if(active){setSession(data.session);setLoading(false)}})
    const {data:listener}=supabase.auth.onAuthStateChange((_event,next)=>setSession(next))
    return ()=>{active=false;listener.subscription.unsubscribe()}
  },[])
  useEffect(()=>{let active=true
    async function load(){if(!session?.user){setProfile(null);return}
      const {data,error}=await supabase.from('profiles').select('email, role, status').eq('id',session.user.id).maybeSingle()
      if(!active)return
      if(error)setNotice('Não foi possível consultar seu perfil: '+error.message)
      else if(data)setProfile(data as Profile)
      else setNotice('Seu login foi reconhecido, mas seu perfil ainda não foi criado.')
    } load();return()=>{active=false}
  },[session])
  const approved=profile?.status==='approved'||profile?.status==='active'
  useEffect(()=>{if(approved)loadSongs()},[approved])
  async function loadSongs(){setBusy(true);const {data,error}=await supabase.from('songs').select('id,title,artist,reference_version,youtube_url,original_key,original_bpm').order('title')
    if(error)setNotice('Erro ao carregar biblioteca: '+error.message);else setSongs((data||[]) as Song[]);setBusy(false)}
  async function loadSetlists(){if(!session?.user)return;setBusy(true);const {data,error}=await supabase.from('setlists').select('id,title,event_date,created_at').eq('user_id',session.user.id).order('event_date',{ascending:false,nullsFirst:false}).order('created_at',{ascending:false});if(error)setNotice('Erro ao carregar setlists: '+error.message);else setSetlists((data||[]) as Setlist[]);setBusy(false)}
  async function createSetlist(e:FormEvent<HTMLFormElement>){e.preventDefault();if(!session?.user)return;setBusy(true);setNotice('');const {error}=await supabase.from('setlists').insert({user_id:session.user.id,title:setlistTitle.trim(),event_date:setlistDate||null});if(error)setNotice('Não foi possível criar o setlist: '+error.message);else{setSetlistTitle('');setSetlistDate('');setSetlistModal(false);setNotice('Setlist criado com sucesso.');await loadSetlists()}setBusy(false)}
  async function loadSections(songId:string){const {data,error}=await supabase.from('song_sections').select('id,song_id,section_type,section_number,position,notes').eq('song_id',songId).order('position')
    if(error)setNotice('Erro ao carregar mapa musical: '+error.message);else setSections((data||[]) as Section[])}
  async function submitAuth(e:FormEvent<HTMLFormElement>){e.preventDefault();setBusy(true);setNotice('')
    try{if(mode==='signup'){const {error}=await supabase.auth.signUp({email,password});if(error)throw error;setNotice('Cadastro enviado! Confirme seu e-mail. Seu acesso ficará pendente até aprovação.')}
      else{const {error}=await supabase.auth.signInWithPassword({email,password});if(error)throw error}}
    catch(err){setNotice(err instanceof Error?err.message:'Não foi possível concluir.')}finally{setBusy(false)}}
  async function googleLogin(){setBusy(true);setNotice('');const {error}=await supabase.auth.signInWithOAuth({provider:'google',options:{redirectTo:window.location.origin}});if(error){setNotice(error.message);setBusy(false)}}
  async function logout(){await supabase.auth.signOut();setProfile(null);setSelected(null);setNotice('')}
  function startNew(){setEditing(null);setForm(EMPTY_FORM);setModalOpen(true);setNotice('')}
  function startEdit(song:Song){setModalOpen(true);setEditing(song);setForm({title:song.title,artist:song.artist,reference_version:song.reference_version||'',youtube_url:song.youtube_url||'',original_key:song.original_key||'',original_bpm:song.original_bpm?.toString()||''});setNotice('')}
  async function saveSong(e:FormEvent<HTMLFormElement>){e.preventDefault();setBusy(true);setNotice('')
    const payload={title:form.title.trim(),artist:form.artist.trim(),reference_version:form.reference_version.trim()||null,youtube_url:form.youtube_url.trim()||null,original_key:form.original_key.trim()||null,original_bpm:form.original_bpm?Number(form.original_bpm):null,updated_at:new Date().toISOString()}
    const result=editing?await supabase.from('songs').update(payload).eq('id',editing.id):await supabase.from('songs').insert({...payload,created_by:session?.user.id})
    if(result.error)setNotice('Não foi possível salvar: '+result.error.message)
    else{await loadSongs();setEditing(null);setModalOpen(false);setSelected(editing?.id||null);setNotice(editing?'Música atualizada.':'Música adicionada à biblioteca.')}
    setBusy(false)}
  async function deleteSong(song:Song){if(!window.confirm('Excluir “'+song.title+'” da biblioteca?'))return
    const {error}=await supabase.from('songs').delete().eq('id',song.id)
    if(error)setNotice('Não foi possível excluir: '+error.message);else{setSongs(prev=>prev.filter(s=>s.id!==song.id));if(selected===song.id){setSelected(null);setSections([])}setNotice('Música excluída.')}}
  async function addSection(e:FormEvent<HTMLFormElement>){e.preventDefault();if(!selected)return
    const n=sectionNumber?Number(sectionNumber):Math.max(0,...sections.filter(s=>s.section_type===sectionType).map(s=>s.section_number))+1
    const {error}=await supabase.from('song_sections').insert({song_id:selected,section_type:sectionType,section_number:n,position:sections.length,notes:sectionNotes.trim()||null})
    if(error)setNotice('Não foi possível adicionar a seção: '+error.message);else{setSectionNotes('');setSectionNumber('');await loadSections(selected)}}
  async function updateSection(id:string,notes:string){const {error}=await supabase.from('song_sections').update({notes}).eq('id',id);if(error)setNotice('Erro ao salvar anotação: '+error.message);else setSections(prev=>prev.map(s=>s.id===id?{...s,notes}:s))}
  async function removeSection(id:string){const {error}=await supabase.from('song_sections').delete().eq('id',id);if(error)setNotice('Erro ao remover seção: '+error.message);else setSections(prev=>prev.filter(s=>s.id!==id))}
  const filtered=useMemo(()=>songs.filter(s=>(s.title+' '+s.artist).toLowerCase().includes(search.toLowerCase())&&(!keyFilter||s.original_key===keyFilter)&&(!bpmFilter||(s.original_bpm??0)>=Number(bpmFilter))),[songs,search,keyFilter,bpmFilter])
  const current=songs.find(s=>s.id===selected)||null
  if(loading)return <main className="app-shell"><p className="loading">Carregando ONDA DM...</p></main>
  return <main className="app-shell">
    <header className="topbar"><a className="brand" href="/" aria-label="ONDA DM início"><span className="brand-mark"><Music2 size={19}/></span><span>ONDA <strong>DM</strong></span></a><span className="connection"><Wifi size={14}/> Acesso pela web</span></header>
    {!session?<section className="auth-layout"><div className="welcome auth-welcome"><p className="eyebrow">GESTÃO MUSICAL</p><h1>Seu repertório.<br/><span>Em perfeita sintonia.</span></h1><p className="intro">Biblioteca compartilhada, mapas musicais e setlists em um só lugar.</p></div><section className="auth-card"><div className="auth-tabs"><button className={mode==='login'?'tab active':'tab'} onClick={()=>{setMode('login');setNotice('')}}>Entrar</button><button className={mode==='signup'?'tab active':'tab'} onClick={()=>{setMode('signup');setNotice('')}}>Criar conta</button></div><h2>{mode==='login'?'Bem-vindo de volta':'Solicitar acesso'}</h2><p className="form-hint">{mode==='login'?'Entre com seu e-mail e senha.':'Novos cadastros precisam ser aprovados por um administrador.'}</p><form onSubmit={submitAuth}><label htmlFor="email">E-mail</label><input id="email" type="email" autoComplete="email" value={email} onChange={e=>setEmail(e.target.value)} required/><label htmlFor="password">Senha</label><input id="password" type="password" autoComplete={mode==='login'?'current-password':'new-password'} minLength={6} value={password} onChange={e=>setPassword(e.target.value)} required/><button className="primary-button" type="submit" disabled={busy}>{busy?'Aguarde...':mode==='login'?'Entrar':'Criar cadastro'} <ArrowRight size={16}/></button></form><div className="or-divider"><span>ou</span></div><button className="google-button" type="button" onClick={googleLogin} disabled={busy}><span className="google-g">G</span> Continuar com Google</button>{notice&&<p className="notice" role="status">{notice}</p>}</section></section>
    :!approved?<section className="dashboard"><div className="pending-card"><ShieldCheck size={28}/><h2>Cadastro recebido</h2><p>Seu usuário está aguardando aprovação de um administrador.</p><span className="status">Status: {profile?.status??'perfil não encontrado'}</span><button className="logout-button" onClick={logout}>Sair</button></div></section>
    :<section className="workspace">
      <aside className="sidebar"><div className="side-label">ESPAÇO DE TRABALHO</div><button className={page==='library'?'nav-item active':'nav-item'} onClick={()=>{setPage('library');setNotice('')}}><BookOpen size={17}/> Biblioteca</button><button type="button" className={page==='setlists'?'nav-item active':'nav-item'} onClick={()=>{setNotice('');setPage('setlists');void loadSetlists()}}><ListMusic size={17}/> Meus setlists</button>{profile?.role==='admin'&&<button className="nav-item" disabled title="Em construção"><ShieldCheck size={17}/> Administração <small>Em breve</small></button>}<div className="sidebar-bottom"><div className="user-email">{profile.email}</div><button className="logout-button" onClick={logout}><LogOut size={15}/> Sair</button></div></aside>
      <div className="library-main">{page==='library'?<><div className="page-heading"><div><p className="eyebrow">BIBLIOTECA COMPARTILHADA</p><h1>Biblioteca <span>musical.</span></h1><p className="intro">Encontre, organize e mantenha as músicas do repertório.</p></div><button className="primary-button add-song" onClick={startNew}><Plus size={17}/> Nova música</button></div>
      {notice&&<p className="notice">{notice}</p>}
      <div className="library-tools"><div className="search-box"><Search size={17}/><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Buscar por música ou artista..."/></div><select value={keyFilter} onChange={e=>setKeyFilter(e.target.value)}><option value="">Todos os tons</option>{['C','C#','Db','D','D#','Eb','E','F','F#','Gb','G','G#','Ab','A','A#','Bb','B'].map(k=><option key={k}>{k}</option>)}</select><select value={bpmFilter} onChange={e=>setBpmFilter(e.target.value)}><option value="">Qualquer BPM</option><option value="60">60+ BPM</option><option value="80">80+ BPM</option><option value="100">100+ BPM</option><option value="120">120+ BPM</option></select></div>
      <div className="library-count">{filtered.length} {filtered.length===1?'música':'músicas'} {busy?'· atualizando':''}</div>
      <div className="library-layout"><div className="song-list">{filtered.map(song=><button key={song.id} className={selected===song.id?'song-row selected':'song-row'} onClick={()=>{setSelected(song.id);loadSections(song.id)}}><span className="song-row-icon"><Music size={17}/></span><span className="song-row-copy"><strong>{song.title}</strong><small>{song.artist}</small></span><span className="song-row-meta">{song.original_key||'—'}{song.original_bpm?' · '+song.original_bpm+' BPM':''}</span><ChevronRight size={15}/></button>)}{filtered.length===0&&<div className="empty-state"><Music size={25}/><strong>Nenhuma música encontrada</strong><span>Experimente mudar a busca ou cadastre uma música.</span></div>}</div>
      <section className="song-detail">{current?<><div className="detail-top"><div><p className="eyebrow">DETALHES DA MÚSICA</p><h2>{current.title}</h2><p className="artist-name">{current.artist}</p></div><div className="detail-actions"><button className="icon-button" title="Editar música" onClick={()=>startEdit(current)}><Pencil size={16}/></button><button className="icon-button danger" title="Excluir música" onClick={()=>deleteSong(current)}><Trash2 size={16}/></button></div></div><div className="song-facts"><div><small>TOM ORIGINAL</small><strong>{current.original_key||'—'}</strong></div><div><small>BPM ORIGINAL</small><strong>{current.original_bpm||'—'}</strong></div></div>{current.reference_version&&<p className="detail-line"><strong>Versão:</strong> {current.reference_version}</p>}{current.youtube_url&&<a className="youtube-link" href={current.youtube_url} target="_blank" rel="noreferrer"><Play size={16}/> Abrir referência no YouTube</a>}<div className="section-heading"><div><p className="eyebrow">ESTRUTURA</p><h3>Mapa musical</h3></div></div><div className="section-list">{sections.map(s=><article className="section-card" key={s.id}><div className="section-card-head"><strong>{s.section_type} {s.section_number}</strong><button className="icon-button danger" title="Remover seção" onClick={()=>removeSection(s.id)}><X size={15}/></button></div><textarea defaultValue={s.notes||''} placeholder="Anotações da seção..." onBlur={e=>{if(e.target.value!==(s.notes||''))updateSection(s.id,e.target.value)}}/></article>)}{sections.length===0&&<p className="muted">Esta música ainda não tem seções no mapa.</p>}</div><form className="add-section-form" onSubmit={addSection}><h4>Adicionar seção</h4><div className="section-form-row"><select value={sectionType} onChange={e=>setSectionType(e.target.value)}>{SECTION_TYPES.map(t=><option key={t}>{t}</option>)}</select><input type="number" min="1" placeholder="Nº automático" value={sectionNumber} onChange={e=>setSectionNumber(e.target.value)}/></div><textarea value={sectionNotes} onChange={e=>setSectionNotes(e.target.value)} placeholder="Anotações (opcional)"/><button className="secondary-button" type="submit"><Plus size={15}/> Adicionar seção</button></form></>:<div className="empty-detail"><Music2 size={32}/><h3>Selecione uma música</h3><p>Escolha uma música na lista para consultar seus detalhes e mapa musical.</p></div>}</section></div></div></>:<div className="setlists-page"><div className="page-heading"><div><p className="eyebrow">SEU REPERTÓRIO</p><h1>Meus <span>setlists.</span></h1><p className="intro">Organize as músicas de cada culto ou evento.</p></div><button className="primary-button add-song" onClick={()=>setSetlistModal(true)}><Plus size={17}/> Novo setlist</button></div>{notice&&<p className="notice">{notice}</p>}<div className="setlist-grid">{setlists.map(item=><article className="setlist-card" key={item.id}><div className="setlist-card-icon"><ListMusic size={19}/></div><div className="setlist-card-copy"><strong>{item.title}</strong><span>{item.event_date?new Date(item.event_date+'T12:00:00').toLocaleDateString('pt-BR'):'Data não definida'}</span></div><span className="setlist-arrow">›</span></article>)}{setlists.length===0&&<div className="empty-state setlist-empty"><ListMusic size={28}/><strong>Você ainda não tem setlists</strong><span>Crie seu primeiro setlist para organizar as músicas de um evento.</span></div>}</div></div>}</div>
    </section>}
    {setlistModal&&<div className="modal-backdrop" role="presentation"><section className="edit-modal setlist-modal"><div className="modal-heading"><div><p className="eyebrow">NOVO SETLIST</p><h2>Criar setlist</h2></div><button className="icon-button" onClick={()=>setSetlistModal(false)}><X size={18}/></button></div><form onSubmit={createSetlist}><label>Nome do setlist *</label><input value={setlistTitle} onChange={e=>setSetlistTitle(e.target.value)} placeholder="Ex.: Culto de domingo" required/><label>Data do evento</label><input type="date" value={setlistDate} onChange={e=>setSetlistDate(e.target.value)}/><div className="modal-actions"><button type="button" className="secondary-button" onClick={()=>setSetlistModal(false)}>Cancelar</button><button type="submit" className="primary-button" disabled={busy}><Save size={16}/>{busy?'Criando...':'Criar setlist'}</button></div></form></section></div>}{modalOpen&&<div className="modal-backdrop" role="presentation"><section className="edit-modal"><div className="modal-heading"><div><p className="eyebrow">{editing?'EDITAR':'NOVA' } MÚSICA</p><h2>{editing?'Editar música':'Adicionar à biblioteca'}</h2></div><button className="icon-button" onClick={()=>setModalOpen(false)}><X size={18}/></button></div><form onSubmit={saveSong}><label>Título *</label><input value={form.title} onChange={e=>setForm({...form,title:e.target.value})} required/><label>Artista / Ministério *</label><input value={form.artist} onChange={e=>setForm({...form,artist:e.target.value})} required/><label>Versão de referência</label><input value={form.reference_version} onChange={e=>setForm({...form,reference_version:e.target.value})} placeholder="Ex.: versão ao vivo / álbum"/><label>Link do YouTube</label><input type="url" value={form.youtube_url} onChange={e=>setForm({...form,youtube_url:e.target.value})} placeholder="https://youtube.com/..."/><div className="modal-fields"><div><label>Tom original</label><select value={form.original_key} onChange={e=>setForm({...form,original_key:e.target.value})}><option value="">Selecione</option>{['C','C#','Db','D','D#','Eb','E','F','F#','Gb','G','G#','Ab','A','A#','Bb','B'].map(k=><option key={k}>{k}</option>)}</select></div><div><label>BPM original</label><input type="number" min="1" max="300" value={form.original_bpm} onChange={e=>setForm({...form,original_bpm:e.target.value})} placeholder="Ex.: 74"/></div></div><div className="modal-actions"><button type="button" className="secondary-button" onClick={()=>{setModalOpen(false);setEditing(null);setForm(EMPTY_FORM)}}>Cancelar</button><button type="submit" className="primary-button" disabled={busy}><Save size={16}/>{busy?'Salvando...':'Salvar música'}</button></div></form></section></div>}
    <footer className="footer"><span className="footer-dot"/> ONDA DM <span>•</span> Primeira versão em desenvolvimento</footer>
  </main>
}
