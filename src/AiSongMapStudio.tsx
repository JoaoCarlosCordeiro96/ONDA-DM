import { useEffect, useMemo, useState } from 'react'
import { ArrowLeft, Bot, Check, Clock3, FileEdit, GripVertical, Plus, RefreshCw, Search, Sparkles, Video, Trash2, Save, Send, X } from 'lucide-react'
import { supabase } from './lib/supabase'

type Section = { section_type: string; section_number: number; repeat_count: number; confidence: 'high' | 'medium' | 'low'; notes: string }
type Job = {
  id: string; source_url: string; source_title: string | null; source_artist: string | null
  status: 'queued' | 'processing' | 'awaiting_review' | 'manual_edit' | 'published'
  stage: string; progress_detail: string | null; analysis_source: string | null; error_message: string | null
  map_sections: Section[]; original_map_sections?: Section[] | null; learning_status?: 'none' | 'pending' | 'approved'; created_at: string; updated_at: string
}
type Tab = 'awaiting_review' | 'manual_edit' | 'published'
const tabs: { id: Tab; label: string }[] = [
  { id: 'awaiting_review', label: 'Aguardando revisão' }, { id: 'manual_edit', label: 'Edição manual' }, { id: 'published', label: 'Publicadas' },
]
const stageLabels: Record<string, string> = { identifying: 'Identificação da música', acquiring_source: 'Obtendo material de referência', analyzing: 'Análise estrutural', assembling: 'Montagem do mapa', review: 'Disponível para revisão', failed: 'Processamento interrompido', published: 'Publicado' }
const blankSection = (): Section => ({ section_type: 'Introdução', section_number: 1, repeat_count: 1, confidence: 'medium', notes: '' })

export default function AiSongMapStudio({ onBack }: { onBack: () => void }) {
  const [jobs, setJobs] = useState<Job[]>([])
  const [tab, setTab] = useState<Tab>('awaiting_review')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [saving, setSaving] = useState(false)
  const [search, setSearch] = useState('')
  const [youtubeUrl, setYoutubeUrl] = useState('')
  const [inputMode, setInputMode] = useState<'youtube' | 'audio' | 'lyrics' | 'youtube_lyrics'>('youtube')
  const [audioFile, setAudioFile] = useState<File | null>(null)
  const [transcript, setTranscript] = useState('')
  const [notes, setNotes] = useState('')
  const [showNew, setShowNew] = useState(false)
  const [notice, setNotice] = useState('')
  const [title, setTitle] = useState('')
  const [artist, setArtist] = useState('')
  const [sections, setSections] = useState<Section[]>([])
  const [draggingSection, setDraggingSection] = useState<number | null>(null)

  async function action(payload: Record<string, unknown>) {
    const { data, error } = await supabase.functions.invoke('ai-song-map-studio', { body: payload })
    if (error) {
      const context = (error as { context?: unknown }).context
      if (context instanceof Response) {
        try {
          const detail = await context.clone().json()
          if (typeof detail?.error === 'string' && detail.error.trim()) throw new Error(detail.error)
          if (typeof detail?.message === 'string' && detail.message.trim()) throw new Error(detail.message)
        } catch (detailError) {
          if (detailError instanceof Error && detailError.message !== 'Unexpected end of JSON input') throw detailError
        }
      }
      throw error
    }
    if (data?.error) throw new Error(data.error)
    return data
  }
  async function loadJobs(isRefresh = false) {
    if (isRefresh) setRefreshing(true); else setLoading(true)
    const { data, error } = await supabase.from('ai_song_map_jobs')
      .select('id,source_url,source_title,source_artist,status,stage,progress_detail,analysis_source,error_message,map_sections,original_map_sections,learning_status,created_at,updated_at')
      .order('created_at', { ascending: true })
    if (error) setNotice('Não foi possível carregar as análises: ' + error.message)
    else setJobs((data || []) as Job[])
    setLoading(false); setRefreshing(false)
  }
  useEffect(() => { void loadJobs() }, [])
  const visibleJobs = useMemo(() => jobs.filter(job => tab === 'awaiting_review'
    ? ['queued', 'processing', 'awaiting_review'].includes(job.status)
    : job.status === tab)
    .filter(job => ((job.source_title || '') + ' ' + (job.source_artist || '')).toLowerCase().includes(search.toLowerCase())), [jobs, tab, search])
  const selected = visibleJobs.find(job => job.id === selectedId) || visibleJobs[0] || null
  useEffect(() => {
    setTitle(selected?.source_title || '')
    setArtist(selected?.source_artist || '')
    setSections((selected?.map_sections || []).map(section => ({ ...section, section_number: section.section_number || 1, repeat_count: section.repeat_count || 1, confidence: section.confidence || 'medium', notes: '' })))
  }, [selected?.id, selected?.updated_at])

  async function submitAnalysis(event: React.FormEvent) {
    event.preventDefault(); setSaving(true); setNotice('')
    try {
      if (inputMode === 'audio' && !audioFile) throw new Error('Selecione um arquivo de áudio.')
      if (inputMode === 'audio' && transcript.trim().length > 45000) throw new Error('A letra ultrapassa o limite de 45 mil caracteres.')
      if (inputMode === 'audio' && audioFile && audioFile.size > 25 * 1024 * 1024) throw new Error('O áudio deve ter no máximo 25 MB.')
      if ((inputMode === 'lyrics' || inputMode === 'youtube_lyrics') && transcript.trim().length < 30) throw new Error('Cole uma letra ou transcrição com pelo menos 30 caracteres.')
      if ((inputMode === 'youtube' || inputMode === 'youtube_lyrics') && !youtubeUrl.trim()) throw new Error('Informe um link válido do YouTube.')
      const result = await action({ action: 'create', source_url: inputMode === 'youtube' || inputMode === 'youtube_lyrics' ? youtubeUrl : '', input_mode: inputMode === 'youtube_lyrics' ? 'youtube' : inputMode, notes })
      const jobId = result.job.id as string
      if (inputMode === 'audio' && audioFile) {
        const safeName = audioFile.name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(-100)
        const storagePath = jobId + '/' + crypto.randomUUID() + '-' + safeName
        const { error: uploadError } = await supabase.storage.from('ai-song-audio').upload(storagePath, audioFile, { contentType: audioFile.type || 'application/octet-stream', upsert: false })
        if (uploadError) throw uploadError
        await action({ action: 'analyze_audio', job_id: jobId, audio_path: storagePath, transcript })
      } else if (inputMode === 'lyrics') {
        await action({ action: 'analyze_text', job_id: jobId, transcript })
      } else if (inputMode === 'youtube' || inputMode === 'youtube_lyrics') {
        await action({ action: 'analyze_youtube', job_id: jobId, transcript: inputMode === 'youtube_lyrics' ? transcript : '' })
      }
      setYoutubeUrl(''); setNotes(''); setTranscript(''); setAudioFile(null); setShowNew(false); setTab('awaiting_review')
      await loadJobs(true); setSelectedId(jobId)
      setNotice('Análise concluída. Revise as seções e os níveis de confiança antes de publicar.')
    } catch (error) { setNotice(error instanceof Error ? error.message : 'Não foi possível criar a análise.') }
    finally { setSaving(false) }
  }
  async function saveReview() {
    if (!selected) return
    setSaving(true); setNotice('')
    try {
      await action({ action: 'save', job_id: selected.id, source_title: title, source_artist: artist, map_sections: sections })
      await loadJobs(true); setTab('manual_edit'); setSelectedId(selected.id); setNotice('Alterações salvas na edição manual.')
    } catch (error) { setNotice(error instanceof Error ? error.message : 'Não foi possível salvar.') }
    finally { setSaving(false) }
  }
  async function approveLearning() {
    if (!selected || selected.learning_status !== 'pending') return
    if (!window.confirm('Aprovar esta correção como exemplo para orientar futuras análises do Gemini?')) return
    setSaving(true); setNotice('')
    try {
      await action({ action: 'approve_learning', job_id: selected.id })
      await loadJobs(true); setSelectedId(selected.id)
      setNotice('Correção aprovada. Ela poderá orientar as próximas análises, sem substituir as evidências de cada música.')
    } catch (error) { setNotice(error instanceof Error ? error.message : 'Não foi possível aprovar o aprendizado.') }
    finally { setSaving(false) }
  }
  async function rejectReview() {
    if (!selected || !window.confirm('Rejeitar e retirar esta análise das filas?')) return
    const rejectedId = selected.id
    setSaving(true); setNotice('')
    try {
      await action({ action: 'reject', job_id: rejectedId })
      setSelectedId(null)
      await loadJobs(true)
      setTab('awaiting_review')
      setNotice('Análise rejeitada e retirada das filas.')
    } catch (error) { setNotice(error instanceof Error ? error.message : 'Não foi possível rejeitar a análise.') }
    finally { setSaving(false) }
  }
  async function publishReview() {
    if (!selected || !window.confirm('Aprovar e publicar este mapa na biblioteca compartilhada?')) return
    const publishingId = selected.id
    setSaving(true); setNotice('Publicando mapa na biblioteca compartilhada...')
    try {
      const result = await action({ action: 'publish', job_id: publishingId, source_title: title, source_artist: artist, map_sections: sections })
      if (!result?.success) throw new Error('O servidor não confirmou a publicação. Atualize a fila e confira o status da análise.')
      if (result?.already_published && !result?.song_id) {
        await loadJobs(true)
        setNotice('Esta análise já consta como publicada. Atualizei a fila; confira a aba Publicadas e a biblioteca.')
        return
      }
      if (!result?.song_id) throw new Error('O servidor respondeu sem informar o cadastro da música. A publicação precisa ser conferida.')
      const { data: librarySong, error: libraryError } = await supabase.from('songs').select('id').eq('id', result.song_id).maybeSingle()
      if (libraryError) throw new Error('A música foi criada, mas não consegui confirmar sua presença na biblioteca: ' + libraryError.message)
      if (!librarySong) throw new Error('O servidor concluiu a etapa de publicação, mas a música não foi encontrada na biblioteca.')
      setTab('published')
      await loadJobs(true)
      setSelectedId(publishingId)
      setNotice('Mapa publicado e confirmado na biblioteca compartilhada.')
    } catch (error) {
      setNotice(error instanceof Error ? 'Falha ao publicar: ' + error.message : 'Falha ao publicar. Tente atualizar a fila.')
    } finally { setSaving(false) }
  }

  return <section className="ai-studio">
    <div className="ai-studio-heading"><div><p className="eyebrow">FERRAMENTA EXCLUSIVA PARA ADMINISTRADORES</p><h1>Estúdio <span>IA.</span></h1><p className="intro">Análise estrutural, revisão editorial e publicação de mapas musicais.</p></div><button className="secondary-button" onClick={onBack}><ArrowLeft size={15}/> Voltar à biblioteca</button></div>
    <div className="ai-studio-intro-card"><div className="ai-studio-intro-icon"><Sparkles size={20}/></div><div><strong>Seu fluxo de mapas começa aqui.</strong><p>Envie uma referência do YouTube, acompanhe a análise e revise cada seção antes de publicar na biblioteca.</p></div><button className="primary-button" onClick={() => setShowNew(value => !value)}><Plus size={16}/> Nova análise</button></div>
    {showNew && <form className="ai-new-analysis" onSubmit={submitAnalysis}>
      <div className="ai-form-title"><Video size={18}/><div><strong>Nova análise musical</strong><small>Escolha a fonte disponível para identificar a estrutura da música.</small></div></div>
      <label>Fonte de análise</label>
      <select value={inputMode} onChange={event => setInputMode(event.target.value as 'youtube' | 'audio' | 'lyrics')}>
        <option value="youtube">Vídeo do YouTube (áudio + transcrição)</option><option value="youtube_lyrics">Link do YouTube + letra</option><option value="audio">Enviar arquivo de áudio</option><option value="lyrics">Somente letra ou transcrição</option>
      </select>
      {(inputMode === 'youtube' || inputMode === 'youtube_lyrics') && <><label>Link do YouTube</label><input type="url" value={youtubeUrl} onChange={event => setYoutubeUrl(event.target.value)} placeholder="https://www.youtube.com/watch?v=..." required/><small>O Gemini recebe o vídeo público como mídia e analisa também sua trilha sonora. A transcrição disponível é apenas apoio para identificar as partes vocais.</small></>}
      {inputMode === 'audio' && <><label>Arquivo de áudio</label><input type="file" accept="audio/mpeg,audio/mp4,audio/wav,audio/x-wav,audio/aac,audio/ogg,audio/webm,audio/flac,.mp3,.m4a,.wav,.aac,.ogg,.webm,.flac" onChange={event => setAudioFile(event.target.files?.[0] || null)} required/><small>Máximo de 25 MB. O Gemini receberá o áudio original para analisar a estrutura musical, incluindo partes instrumentais.</small><label>Letra da música <span>(opcional, como apoio)</span></label><textarea value={transcript} onChange={event => setTranscript(event.target.value)} placeholder="Cole a letra para ajudar a identificar versos, refrões e pontes..." rows={5}/><small>A letra complementa a escuta do áudio; não substitui a análise sonora.</small></>}
      {(inputMode === 'lyrics' || inputMode === 'youtube_lyrics') && <><label>{inputMode === 'youtube_lyrics' ? 'Letra da música' : 'Letra ou transcrição'}</label><textarea value={transcript} onChange={event => setTranscript(event.target.value)} placeholder="Cole aqui a letra completa..." rows={6} required/><small>{inputMode === 'youtube_lyrics' ? 'A letra será usada como fonte principal para identificar as seções; a transcrição do vídeo será complementar.' : 'Somente a letra pode não revelar interlúdios, solos e outras partes instrumentais.'}</small></>}
      <label>Orientações adicionais <span>(opcional)</span></label><textarea value={notes} onChange={event => setNotes(event.target.value)} placeholder="Ex.: atenção à repetição do refrão final..." rows={2}/>
      <div className="ai-form-footer"><small>As orientações serão descartadas após o processamento.</small><button className="primary-button" type="submit" disabled={saving}>{saving ? 'Processando...' : 'Iniciar análise'} <Send size={15}/></button></div>
    </form>}
    <div className="ai-studio-toolbar"><div className="ai-tabs">{tabs.map(item => <button key={item.id} className={tab === item.id ? 'ai-tab active' : 'ai-tab'} onClick={() => { setTab(item.id); setSelectedId(null) }}>{item.label}<span>{jobs.filter(job => item.id === 'awaiting_review' ? ['queued', 'processing', 'awaiting_review'].includes(job.status) : job.status === item.id).length}</span></button>)}</div><button className="icon-button" title="Atualizar fila" onClick={() => void loadJobs(true)} disabled={refreshing}><RefreshCw size={16}/></button></div>
    {notice && <p className="notice">{notice}</p>}
    <div className="ai-studio-workspace"><aside className="ai-job-panel"><div className="ai-job-search"><Search size={15}/><input value={search} onChange={event => setSearch(event.target.value)} placeholder="Buscar música ou artista"/></div>
      {loading ? <p className="muted">Carregando análises...</p> : visibleJobs.length === 0 ? <div className="ai-empty"><Bot size={26}/><strong>Nenhuma análise nesta fila</strong><span>Quando uma análise chegar a esta etapa, ela aparecerá aqui.</span></div> : visibleJobs.map(job => <button key={job.id} className={selected?.id === job.id ? 'ai-job-row selected' : 'ai-job-row'} onClick={() => setSelectedId(job.id)}><span className="ai-job-status"><Clock3 size={13}/>{job.status === 'queued' ? 'Na fila' : job.status === 'processing' ? 'Em processamento' : job.status === 'awaiting_review' ? 'Aguardando revisão' : job.status === 'manual_edit' ? 'Edição manual' : 'Publicada'}</span><strong>{job.source_title || 'Título ainda não identificado'}</strong><small>{job.source_artist || 'Artista não identificado'}</small><span className="ai-job-date">{new Date(job.created_at).toLocaleDateString('pt-BR')}</span></button>)}
    </aside><section className="ai-review-panel">{!selected ? <div className="ai-empty ai-review-empty"><FileEdit size={30}/><strong>Área de revisão</strong><span>Selecione uma análise na lista para conferir o mapa musical.</span></div> : <>
      <div className="ai-review-heading"><div><p className="eyebrow">REVISÃO DO MAPA</p><h2>{selected.source_title || 'Música sem título identificado'}</h2><p>{selected.source_artist || 'Artista não identificado'}</p></div><span className="ai-source-pill">{selected.analysis_source === 'video_lyrics' ? 'Vídeo + letra' : selected.analysis_source === 'video' ? 'Vídeo + áudio' : selected.analysis_source === 'audio' ? 'Áudio analisado' : selected.analysis_source === 'lyrics' ? 'Fonte de letra' : 'Fonte não definida'}</span></div>
      {(selected.status === 'queued' || selected.status === 'processing') && <div className="ai-progress"><strong>{stageLabels[selected.stage] || selected.stage}</strong><p>{selected.progress_detail || 'A análise ainda está em andamento.'}</p></div>}
      {selected.error_message && <div className="ai-error"><strong>Não foi possível concluir a análise</strong><p>{selected.error_message}</p><small>Etapa: {stageLabels[selected.stage] || selected.stage}</small></div>}
      <div className="ai-editor-fields"><label>Título<input value={title} onChange={event => setTitle(event.target.value)}/></label><label>Artista<input value={artist} onChange={event => setArtist(event.target.value)}/></label></div>
      <div className="ai-preview-title"><div><p className="eyebrow">PRÉVIA DO MAPA</p><h3>Estrutura musical</h3></div><span>{sections.length} seções</span></div>
      <div className="ai-map-preview">{sections.map((section, index) => <article className="ai-map-section" key={index} draggable onDragStart={event => { setDraggingSection(index); event.dataTransfer.effectAllowed = 'move'; event.dataTransfer.setData('text/plain', String(index)) }} onDragOver={event => event.preventDefault()} onDrop={event => { event.preventDefault(); const from = Number(event.dataTransfer.getData('text/plain')); if (!Number.isInteger(from) || from < 0 || from >= sections.length || from === index) return; setSections(current => { const next = [...current]; const [moved] = next.splice(from, 1); next.splice(index, 0, moved); return next }); setDraggingSection(null) }} onDragEnd={() => setDraggingSection(null)} style={{ opacity: draggingSection === index ? 0.55 : 1 }}><div className="ai-section-edit-row"><span title="Arraste para reorganizar" style={{display:"grid",placeItems:"center",cursor:"grab",color:"#9b94ae"}}><GripVertical size={16}/></span><input aria-label="Nome da seção" value={section.section_type} onChange={event => setSections(current => current.map((item, i) => i === index ? { ...item, section_type: event.target.value } : item))}/><input aria-label="Número da seção" type="number" min="1" value={section.section_number} onChange={event => setSections(current => current.map((item, i) => i === index ? { ...item, section_number: Number(event.target.value) } : item))}/><label className="ai-repeat-control">Repetições <input aria-label="Quantidade de repetições" type="number" min="1" max="99" value={section.repeat_count || 1} onChange={event => setSections(current => current.map((item, i) => i === index ? { ...item, repeat_count: Math.max(1,Math.min(99,Number(event.target.value)||1)) } : item))}/><span>X</span></label><select aria-label="Confiança" value={section.confidence} onChange={event => setSections(current => current.map((item, i) => i === index ? { ...item, confidence: event.target.value as Section['confidence'] } : item))}><option value="high">Alta</option><option value="medium">Média</option><option value="low">Baixa</option></select><button className="icon-button danger" title="Remover seção" onClick={() => setSections(current => current.filter((_, i) => i !== index))}><Trash2 size={14}/></button></div><button type="button" className="secondary-button" onClick={() => setSections(current => [...current.slice(0,index+1), { ...blankSection(), section_number: 1, repeat_count: 1 }, ...current.slice(index+1)])}><Plus size={13}/> Inserir seção abaixo</button></article>)}</div>
      <div className="ai-editor-actions"><button className="secondary-button" onClick={() => setSections(current => [...current, { ...blankSection(), section_number: current.filter(item => item.section_type === 'Introdução').length + 1, repeat_count: 1 }])}><Plus size={14}/> Adicionar seção</button><button className="secondary-button" disabled={saving} onClick={() => void rejectReview()}><X size={14}/> Rejeitar análise</button><button className="secondary-button" disabled={saving} onClick={() => void saveReview()}><Save size={14}/> Salvar edição</button>{(selected.status === 'manual_edit' || selected.status === 'published') && selected.learning_status === 'pending' && <button className="secondary-button" disabled={saving} onClick={() => void approveLearning()}><Check size={14}/> Aprovar como aprendizado</button>}<button className="primary-button" disabled={saving || sections.length === 0 || selected.status === 'published'} onClick={() => void publishReview()}><Check size={15}/> Aprovar e publicar</button></div>
      <div className="ai-review-footer"><small>Solicitada em {new Date(selected.created_at).toLocaleString('pt-BR')}</small><a href={selected.source_url} target="_blank" rel="noreferrer">Abrir referência ↗</a></div>
    </>}</section></div>
  </section>
}
