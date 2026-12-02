import { useEffect, useMemo, useState } from 'react'
import { ArrowLeft, Bot, Check, Clock3, FileEdit, Plus, RefreshCw, Search, Sparkles, Youtube } from 'lucide-react'
import { supabase } from './lib/supabase'

type Job = {
  id: string
  source_url: string
  source_title: string | null
  source_artist: string | null
  status: 'queued' | 'processing' | 'awaiting_review' | 'manual_edit' | 'published'
  stage: string
  progress_detail: string | null
  analysis_source: string | null
  error_message: string | null
  map_sections: Array<{ section_type: string; section_number?: number; confidence?: 'high' | 'medium' | 'low'; notes?: string }>
  created_at: string
  updated_at: string
}

type Tab = 'awaiting_review' | 'manual_edit' | 'published'

const tabs: { id: Tab; label: string }[] = [
  { id: 'awaiting_review', label: 'Aguardando revisão' },
  { id: 'manual_edit', label: 'Edição manual' },
  { id: 'published', label: 'Publicadas' },
]

const stageLabels: Record<string, string> = {
  identifying: 'Identificação da música',
  acquiring_source: 'Obtendo material de referência',
  analyzing: 'Análise estrutural',
  assembling: 'Montagem do mapa',
  review: 'Disponível para revisão',
  failed: 'Processamento interrompido',
}

export default function AiSongMapStudio({ onBack }: { onBack: () => void }) {
  const [jobs, setJobs] = useState<Job[]>([])
  const [tab, setTab] = useState<Tab>('awaiting_review')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [search, setSearch] = useState('')
  const [youtubeUrl, setYoutubeUrl] = useState('')
  const [notes, setNotes] = useState('')
  const [showNew, setShowNew] = useState(false)
  const [notice, setNotice] = useState('')

  async function loadJobs(isRefresh = false) {
    if (isRefresh) setRefreshing(true)
    else setLoading(true)
    const { data, error } = await supabase.from('ai_song_map_jobs')
      .select('id,source_url,source_title,source_artist,status,stage,progress_detail,analysis_source,error_message,map_sections,created_at,updated_at')
      .order('created_at', { ascending: true })
    if (error) setNotice('Não foi possível carregar as análises: ' + error.message)
    else {
      const rows = (data || []) as Job[]
      setJobs(rows)
      if (selectedId && !rows.some(row => row.id === selectedId)) setSelectedId(null)
    }
    setLoading(false)
    setRefreshing(false)
  }

  useEffect(() => { void loadJobs() }, [])

  const visibleJobs = useMemo(() => jobs
    .filter(job => job.status === tab)
    .filter(job => ((job.source_title || '') + ' ' + (job.source_artist || '')).toLowerCase().includes(search.toLowerCase())),
    [jobs, tab, search])
  const selected = visibleJobs.find(job => job.id === selectedId) || visibleJobs[0] || null

  function submitAnalysis(event: React.FormEvent) {
    event.preventDefault()
    setNotice('A interface está pronta. O envio para análise será ativado junto com a função segura de processamento de IA.')
  }

  return <section className="ai-studio">
    <div className="ai-studio-heading">
      <div>
        <p className="eyebrow">FERRAMENTA EXCLUSIVA PARA ADMINISTRADORES</p>
        <h1>Estúdio <span>IA.</span></h1>
        <p className="intro">Análise estrutural, revisão editorial e publicação de mapas musicais.</p>
      </div>
      <button className="secondary-button" onClick={onBack}><ArrowLeft size={15}/> Voltar à biblioteca</button>
    </div>

    <div className="ai-studio-intro-card">
      <div className="ai-studio-intro-icon"><Sparkles size={20}/></div>
      <div><strong>Seu fluxo de mapas começa aqui.</strong><p>Envie uma referência do YouTube, acompanhe a análise e revise cada seção antes de publicar na biblioteca.</p></div>
      <button className="primary-button" onClick={() => setShowNew(value => !value)}><Plus size={16}/> Nova análise</button>
    </div>

    {showNew && <form className="ai-new-analysis" onSubmit={submitAnalysis}>
      <div className="ai-form-title"><Youtube size={18}/><div><strong>Nova análise musical</strong><small>Informe o vídeo de referência e, se quiser, uma orientação para esta análise.</small></div></div>
      <label>Link do YouTube</label>
      <input type="url" value={youtubeUrl} onChange={event => setYoutubeUrl(event.target.value)} placeholder="https://www.youtube.com/watch?v=..." required />
      <label>Orientações adicionais <span>(opcional)</span></label>
      <textarea value={notes} onChange={event => setNotes(event.target.value)} placeholder="Ex.: atenção à repetição do refrão final..." rows={3}/>
      <div className="ai-form-footer"><small>As orientações serão usadas somente nesta análise e descartadas ao final.</small><button className="primary-button" type="submit" disabled>Enviar para análise <Sparkles size={15}/></button></div>
      <p className="ai-coming-soon">O envio será habilitado quando a função segura de processamento estiver conectada.</p>
    </form>}

    <div className="ai-studio-toolbar">
      <div className="ai-tabs">{tabs.map(item => <button key={item.id} className={tab === item.id ? 'ai-tab active' : 'ai-tab'} onClick={() => { setTab(item.id); setSelectedId(null) }}>{item.label}<span>{jobs.filter(job => job.status === item.id).length}</span></button>)}</div>
      <button className="icon-button" title="Atualizar fila" onClick={() => void loadJobs(true)} disabled={refreshing}><RefreshCw size={16}/></button>
    </div>

    {notice && <p className="notice">{notice}</p>}
    <div className="ai-studio-workspace">
      <aside className="ai-job-panel">
        <div className="ai-job-search"><Search size={15}/><input value={search} onChange={event => setSearch(event.target.value)} placeholder="Buscar música ou artista"/></div>
        {loading ? <p className="muted">Carregando análises...</p> : visibleJobs.length === 0 ? <div className="ai-empty"><Bot size={26}/><strong>Nenhuma análise nesta fila</strong><span>Quando uma análise chegar a esta etapa, ela aparecerá aqui.</span></div> : visibleJobs.map(job => <button key={job.id} className={selected?.id === job.id ? 'ai-job-row selected' : 'ai-job-row'} onClick={() => setSelectedId(job.id)}>
          <span className="ai-job-status"><Clock3 size={13}/>{job.status === 'awaiting_review' ? 'Aguardando revisão' : job.status === 'manual_edit' ? 'Edição manual' : 'Publicada'}</span>
          <strong>{job.source_title || 'Título ainda não identificado'}</strong><small>{job.source_artist || 'Artista não identificado'}</small>
          <span className="ai-job-date">{new Date(job.created_at).toLocaleDateString('pt-BR')}</span>
        </button>)}
      </aside>

      <section className="ai-review-panel">
        {!selected ? <div className="ai-empty ai-review-empty"><FileEdit size={30}/><strong>Área de revisão</strong><span>Selecione uma análise na lista para conferir o mapa musical.</span></div> : <>
          <div className="ai-review-heading"><div><p className="eyebrow">REVISÃO DO MAPA</p><h2>{selected.source_title || 'Música sem título identificado'}</h2><p>{selected.source_artist || 'Artista não identificado'}</p></div><span className="ai-source-pill">{selected.analysis_source === 'video' ? 'Análise do vídeo' : selected.analysis_source === 'lyrics' ? 'Fonte de letra' : 'Fonte não definida'}</span></div>
          {(selected.status === 'queued' || selected.status === 'processing') && <div className="ai-progress"><strong>{stageLabels[selected.stage] || selected.stage}</strong><p>{selected.progress_detail || 'A análise ainda está em andamento.'}</p></div>}
          {selected.error_message && <div className="ai-error"><strong>Não foi possível concluir a análise</strong><p>{selected.error_message}</p><small>Etapa: {stageLabels[selected.stage] || selected.stage}</small></div>}
          <div className="ai-preview-title"><div><p className="eyebrow">PRÉVIA DO MAPA</p><h3>Estrutura musical</h3></div><span>{selected.map_sections?.length || 0} seções</span></div>
          {selected.map_sections?.length ? <div className="ai-map-preview">{selected.map_sections.map((section, index) => <article className="ai-map-section" key={index}><div><strong>{section.section_type} {section.section_number || ''}</strong><span className={'ai-confidence ' + (section.confidence || 'medium')}>{section.confidence === 'high' ? 'Alta confiança' : section.confidence === 'low' ? 'Baixa confiança' : 'Confiança média'}</span></div>{section.notes && <p>{section.notes}</p>}</article>)}</div> : <div className="ai-empty ai-map-empty"><span>O mapa ainda não foi montado.</span></div>}
          <div className="ai-review-footer"><small>Solicitada em {new Date(selected.created_at).toLocaleString('pt-BR')}</small><a href={selected.source_url} target="_blank" rel="noreferrer">Abrir referência ↗</a></div>
          <div className="ai-editor-placeholder"><Check size={16}/><span>A edição, rejeição e aprovação serão conectadas na próxima etapa do fluxo.</span></div>
        </>}
      </section>
    </div>
  </section>
}
