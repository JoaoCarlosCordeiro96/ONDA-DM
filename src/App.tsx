import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { BookOpen, ListMusic, ShieldCheck, Wifi, Music2, ArrowRight, LogOut, Plus, Search, Pencil, Trash2, X, Play, Music, Save, ChevronRight, GripVertical, Copy, Timer, Minus, Users, UserCheck, Ban, UserCog, UserX, RefreshCw } from 'lucide-react'
import { supabase } from './lib/supabase'
import AiSongMapStudio from './AiSongMapStudio'
import type { Session } from '@supabase/supabase-js'

type Profile = { id: string; email: string; role: string; status: string }
type AdminUser = { id: string; email: string; role: string; status: string }
type Song = { id: string; title: string; artist: string; reference_version: string | null; youtube_url: string | null; original_key: string | null; original_bpm: number | null }
type Section = { id: string; song_id: string; section_type: string; section_number: number; position: number; repeat_count: number; notes: string | null }
type Setlist = { id: string; title: string; event_date: string | null; created_at: string }
type SetlistSong = { id: string; setlist_id: string; original_song_id: string | null; title: string; artist: string; reference_version: string | null; youtube_url: string | null; musical_key: string | null; bpm: number | null; position: number }
type LiveSection = { id: string; setlist_song_id: string; section_type: string; section_number: number; position: number; repeat_count: number; notes: string | null }
const SECTION_TYPES = ['Introdução','Estrofe','Pré-refrão','Refrão','Pós-refrão','Ponte','Interlúdio','Solo','Final']
const EMPTY_FORM = { title:'', artist:'', reference_version:'', youtube_url:'', original_key:'', original_bpm:'' }

function youtubeThumbnail(url:string|null){
  if(!url)return null
  try{
    const parsed=new URL(url)
    const host=parsed.hostname.replace(/^www\./,'')
    let id=''
    if(host==='youtu.be')id=parsed.pathname.split('/').filter(Boolean)[0]||''
    else if(host==='youtube.com'||host==='m.youtube.com'||host==='music.youtube.com')id=parsed.searchParams.get('v')||parsed.pathname.match(/^\/(?:embed|shorts|live)\/([^/?]+)/)?.[1]||''
    return /^[A-Za-z0-9_-]{11}$/.test(id)?'https://i.ytimg.com/vi/'+id+'/mqdefault.jpg':null
  }catch{return null}
}


function Metronome({ initialBpm, onBack }: { initialBpm:number; onBack:()=>void }) {
  const [bpm,setBpm]=useState(Math.min(300,Math.max(30,initialBpm||80)))
  const [beats,setBeats]=useState(4)
  const [volume,setVolume]=useState(65)
  const [playing,setPlaying]=useState(false)
  const [sound,setSound]=useState<'beep'|'clap'|'wood'>('beep')
  const [accent,setAccent]=useState(true)
  const [activeBeat,setActiveBeat]=useState(-1)
  const audioRef=useRef<AudioContext|null>(null)
  useEffect(()=>{
    if(!playing){setActiveBeat(-1);return}
    let beat=0
    const tick=()=>{
      const context=audioRef.current
      if(!context)return
      const isHead=beat===0&&accent
      const level=(volume/100)*(isHead?0.24:0.15)
      if(sound==='clap'){
        const buffer=context.createBuffer(1,Math.floor(context.sampleRate*0.12),context.sampleRate)
        const data=buffer.getChannelData(0)
        for(let i=0;i<data.length;i++)data[i]=(Math.random()*2-1)*(1-i/data.length)
        const source=context.createBufferSource()
        const filter=context.createBiquadFilter()
        const gain=context.createGain()
        source.buffer=buffer;filter.type='highpass';filter.frequency.value=900
        gain.gain.setValueAtTime(level*1.8,context.currentTime)
        gain.gain.exponentialRampToValueAtTime(0.001,context.currentTime+0.12)
        source.connect(filter);filter.connect(gain);gain.connect(context.destination)
        source.start()
      }else{
        const oscillator=context.createOscillator()
        const gain=context.createGain()
        oscillator.type=sound==='wood'?'triangle':'sine'
        oscillator.frequency.value=sound==='wood'?(isHead?1050:760):(isHead?1450:950)
        gain.gain.setValueAtTime(level,context.currentTime)
        gain.gain.exponentialRampToValueAtTime(0.001,context.currentTime+0.065)
        oscillator.connect(gain);gain.connect(context.destination)
        oscillator.start();oscillator.stop(context.currentTime+0.07)
      }
      setActiveBeat(beat)
      beat=(beat+1)%beats
    }
    tick()
    const timer=window.setInterval(tick,60000/bpm)
    return ()=>window.clearInterval(timer)
  },[playing,bpm,beats,volume,sound,accent])
  async function toggle(){
    if(playing){setPlaying(false);return}
    try{
      if(!audioRef.current)audioRef.current=new window.AudioContext()
      if(audioRef.current.state==='suspended')await audioRef.current.resume()
      setPlaying(true)
    }catch{setPlaying(false)}
  }
  useEffect(()=>()=>{void audioRef.current?.close()},[])
  return <section className="metronome-page">
    <div className="page-heading"><div><p className="eyebrow">FERRAMENTA MUSICAL</p><h1>Metro<span>nomo.</span></h1><p className="intro">Pulso preciso para seus ensaios e ministrações.</p></div><button className="secondary-button" onClick={onBack}>← Voltar</button></div>
    <div className="metronome-panel">
      <p className="eyebrow">BATIDAS POR MINUTO</p>
      <div className="metronome-bpm"><button className="icon-button" onClick={()=>setBpm(v=>Math.max(30,v-1))} aria-label="Diminuir BPM"><Minus/></button><strong>{bpm}</strong><button className="icon-button" onClick={()=>setBpm(v=>Math.min(300,v+1))} aria-label="Aumentar BPM"><Plus/></button></div>
      <input className="metronome-range" type="range" min="30" max="300" value={bpm} onChange={e=>setBpm(Number(e.target.value))}/>
      <div className="metronome-beats" aria-label="Visualização do compasso">{Array.from({length:beats},(_,i)=><span key={i} className={activeBeat===i?'metronome-beat active':'metronome-beat'}>{i+1}</span>)}</div>
      <div className="metronome-options">
        <label>Compasso<select value={beats} onChange={e=>setBeats(Number(e.target.value))}><option value="2">2/4</option><option value="3">3/4</option><option value="4">4/4</option><option value="6">6/8</option></select></label>
        <label>Volume <strong>{volume}%</strong><input type="range" min="0" max="100" value={volume} onChange={e=>setVolume(Number(e.target.value))}/></label>
      </div>
      <div className="metronome-sounds"><p className="eyebrow">SONORIDADE</p><div className="metronome-sound-options">
        <button type="button" className={sound==='beep'?'selected':''} onClick={()=>setSound('beep')}><span className="sound-sample sound-beep"/>Agudo</button>
        <button type="button" className={sound==='clap'?'selected':''} onClick={()=>setSound('clap')}><span className="sound-sample sound-clap"/>Clap</button>
        <button type="button" className={sound==='wood'?'selected':''} onClick={()=>setSound('wood')}><span className="sound-sample sound-wood"/>Madeira</button>
      </div></div>
      <label className="metronome-accent"><input type="checkbox" checked={accent} onChange={e=>setAccent(e.target.checked)}/><span><strong>Acentuar primeiro tempo</strong><small>Desative para deixar todos os cliques iguais.</small></span></label>
      <button className={playing?'metronome-stop':'metronome-start'} onClick={()=>void toggle()}>{playing?'Parar':'Iniciar metrônomo'}</button>
      <p className="metronome-hint">As luzes acompanham cada tempo do compasso.</p>
    </div>
  </section>
}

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
  const [activeSetlist,setActiveSetlist]=useState<Setlist|null>(null)
  const [setlistSongs,setSetlistSongs]=useState<SetlistSong[]>([])
  const [liveMode,setLiveMode]=useState(false)
  const [liveLoading,setLiveLoading]=useState(false)
  const [liveSections,setLiveSections]=useState<LiveSection[]>([])
  const [expandedSetlistSong,setExpandedSetlistSong]=useState<string|null>(null)
  const [deletedSectionIds,setDeletedSectionIds]=useState<string[]>([])
  const [page,setPage]=useState<'library'|'setlists'|'metronome'|'admin'|'ai-studio'>('library')
  const [adminUsers,setAdminUsers]=useState<AdminUser[]>([])
  const [adminLoading,setAdminLoading]=useState(false)
  const [metronomeInitialBpm,setMetronomeInitialBpm]=useState(80)
  const [setlistModal,setSetlistModal]=useState(false)
  const [setlistTitle,setSetlistTitle]=useState('')
  const [setlistDate,setSetlistDate]=useState('')
  const [sections,setSections]=useState<Section[]>([])
  const [selected,setSelected]=useState<string|null>(null)
  const [songDetailOpen,setSongDetailOpen]=useState(false)
  const [search,setSearch]=useState('')
  const [keyFilter,setKeyFilter]=useState('')
  const [bpmFilter,setBpmFilter]=useState('')
  const [editing,setEditing]=useState<Song|null>(null)
  const [modalOpen,setModalOpen]=useState(false)
  const [form,setForm]=useState(EMPTY_FORM)
  const [sectionType,setSectionType]=useState(SECTION_TYPES[0])
  const [sectionNumber,setSectionNumber]=useState('')
  const [draggingSongSection,setDraggingSongSection]=useState<number|null>(null)

  useEffect(()=>{let active=true
    supabase.auth.getSession().then(({data})=>{if(active){setSession(data.session);setLoading(false)}})
    const {data:listener}=supabase.auth.onAuthStateChange((_event,next)=>setSession(next))
    return ()=>{active=false;listener.subscription.unsubscribe()}
  },[])
  useEffect(()=>{let active=true
    async function load(){if(!session?.user){setProfile(null);return}
      const {data,error}=await supabase.from('profiles').select('id, email, role, status').eq('id',session.user.id).maybeSingle()
      if(!active)return
      if(error)setNotice('Não foi possível consultar seu perfil: '+error.message)
      else if(data)setProfile(data as Profile)
      else setNotice('Seu login foi reconhecido, mas seu perfil ainda não foi criado.')
    } load();return()=>{active=false}
  },[session])
  const approved=profile?.status==='approved'||profile?.status==='active'
  useEffect(()=>{if(approved)loadSongs()},[approved])
  async function adminRequest(body:{action:string;userId?:string;patch?:Record<string,string>}){const {data,error}=await supabase.functions.invoke('admin-users',{body});if(error)throw error;if(data?.error)throw new Error(data.error);return data}
  async function loadAdminUsers(){if(profile?.role!=='admin')return;setAdminLoading(true);try{const data=await adminRequest({action:'list'});setAdminUsers((data.users||[]) as AdminUser[])}catch(err){setNotice('Não foi possível carregar usuários: '+(err instanceof Error?err.message:'erro inesperado'))}finally{setAdminLoading(false)}}
  async function updateAdminUser(user:AdminUser,patch:Record<string,string>,confirmation?:string){if(user.id===session?.user.id&&patch.status==='blocked'){setNotice('Você não pode bloquear sua própria conta.');return}if(confirmation&&!window.confirm(confirmation))return;setBusy(true);setNotice('');try{await adminRequest({action:'update',userId:user.id,patch});setNotice('Usuário atualizado com sucesso.');await loadAdminUsers()}catch(err){setNotice('Não foi possível atualizar usuário: '+(err instanceof Error?err.message:'erro inesperado'))}finally{setBusy(false)}}
  async function deleteAdminUser(user:AdminUser){if(user.id===session?.user.id){setNotice('Você não pode excluir sua própria conta.');return}if(!window.confirm('Excluir definitivamente '+user.email+'? Esta ação não pode ser desfeita.'))return;setBusy(true);setNotice('');try{await adminRequest({action:'delete',userId:user.id});setNotice('Usuário excluído.');await loadAdminUsers()}catch(err){setNotice('Não foi possível excluir usuário: '+(err instanceof Error?err.message:'erro inesperado'))}finally{setBusy(false)}}
  async function loadSongs(){setBusy(true);const {data,error}=await supabase.from('songs').select('id,title,artist,reference_version,youtube_url,original_key,original_bpm').order('title')
    if(error)setNotice('Erro ao carregar biblioteca: '+error.message);else setSongs((data||[]) as Song[]);setBusy(false)}
  async function loadSetlists(){if(!session?.user)return;setBusy(true);const {data,error}=await supabase.from('setlists').select('id,title,event_date,created_at').eq('user_id',session.user.id).order('event_date',{ascending:false,nullsFirst:false}).order('created_at',{ascending:false});if(error)setNotice('Erro ao carregar setlists: '+error.message);else setSetlists((data||[]) as Setlist[]);setBusy(false)}
  async function openSetlist(item:Setlist){setActiveSetlist(item);setExpandedSetlistSong(null);setNotice('');setBusy(true);const {data,error}=await supabase.from('setlist_songs').select('id,setlist_id,original_song_id,title,artist,reference_version,youtube_url,musical_key,bpm,position').eq('setlist_id',item.id).order('position');if(error)setNotice('Erro ao abrir setlist: '+error.message);else{const rows=(data||[]) as SetlistSong[];setSetlistSongs(rows);if(rows.length){const {data:parts,error:partsError}=await supabase.from('setlist_song_sections').select('id,setlist_song_id,section_type,section_number,position,repeat_count,notes').in('setlist_song_id',rows.map(x=>x.id)).order('position');if(partsError)setNotice('Setlist aberto, mas não foi possível carregar as anotações: '+partsError.message);else setLiveSections((parts||[]) as LiveSection[])}else setLiveSections([])}setBusy(false)}
  async function enterLiveMode(){if(!activeSetlist)return;if(setlistSongs.length===0){setNotice('Adicione músicas ao setlist antes de iniciar o Play ao Vivo.');return}setLiveSections([]);setLiveMode(true);setLiveLoading(true);setNotice('Abrindo Play ao Vivo e carregando mapas...');try{const ids=setlistSongs.map(s=>s.id);const {data,error}=await supabase.from('setlist_song_sections').select('id,setlist_song_id,section_type,section_number,position,repeat_count,notes').in('setlist_song_id',ids).order('position');if(error){setNotice('Play ao Vivo abriu, mas houve um erro ao carregar os mapas: '+error.message)}else{setLiveSections((data||[]) as LiveSection[]);setNotice('')}}catch(err){setNotice('Play ao Vivo abriu, mas não foi possível carregar os mapas: '+(err instanceof Error?err.message:'erro inesperado'))}finally{setLiveLoading(false)}}
  async function addSongToSetlist(song:Song){if(!activeSetlist)return;if(setlistSongs.some(s=>s.original_song_id===song.id)){setNotice('Essa música já está neste setlist.');return}setBusy(true);setNotice('');const position=setlistSongs.length;const {data,error}=await supabase.from('setlist_songs').insert({setlist_id:activeSetlist.id,original_song_id:song.id,title:song.title,artist:song.artist,reference_version:song.reference_version,youtube_url:song.youtube_url,musical_key:song.original_key,bpm:song.original_bpm,position}).select('id,setlist_id,original_song_id,title,artist,reference_version,youtube_url,musical_key,bpm,position').single();if(error)setNotice('Não foi possível adicionar a música: '+error.message);else{setSetlistSongs(prev=>[...prev,data as SetlistSong]);const {data:parts}=await supabase.from('song_sections').select('section_type,section_number,position,repeat_count').eq('song_id',song.id).order('position');if(parts?.length){const {data:createdParts,error:copyError}=await supabase.from('setlist_song_sections').insert(parts.map(p=>({...p,setlist_song_id:data.id,notes:null}))).select('id,setlist_song_id,section_type,section_number,position,repeat_count,notes');if(createdParts)setLiveSections(prev=>[...prev,...createdParts as LiveSection[]]);if(copyError)setNotice('Música adicionada, mas não foi possível copiar o mapa: '+copyError.message)}}setBusy(false)}
  async function updateSetlistSong(id:string,patch:Partial<Pick<SetlistSong,'musical_key'|'bpm'>>){const {error}=await supabase.from('setlist_songs').update(patch).eq('id',id);if(error)setNotice('Não foi possível atualizar tom/BPM: '+error.message);else setSetlistSongs(prev=>prev.map(s=>s.id===id?{...s,...patch}:s))}
  async function removeSetlistSong(item:SetlistSong){const {error}=await supabase.from('setlist_songs').delete().eq('id',item.id);if(error)setNotice('Não foi possível remover: '+error.message);else setSetlistSongs(prev=>prev.filter(s=>s.id!==item.id))}
  async function reorderSetlistSongs(fromIndex:number,toIndex:number){if(!activeSetlist||fromIndex===toIndex||fromIndex<0||toIndex<0||toIndex>=setlistSongs.length)return;const reordered=[...setlistSongs];const [moved]=reordered.splice(fromIndex,1);reordered.splice(toIndex,0,moved);setBusy(true);setNotice('');const staged=await Promise.all(reordered.map((song,index)=>supabase.from('setlist_songs').update({position:-(index+1)}).eq('id',song.id)));const stageError=staged.find(result=>result.error)?.error;if(stageError){setNotice('Não foi possível reorganizar: '+stageError.message);setBusy(false);return}const saved=await Promise.all(reordered.map((song,index)=>supabase.from('setlist_songs').update({position:index}).eq('id',song.id)));const saveError=saved.find(result=>result.error)?.error;if(saveError){setNotice('A ordem não foi concluída: '+saveError.message);const {data}=await supabase.from('setlist_songs').select('id,setlist_id,original_song_id,title,artist,reference_version,youtube_url,musical_key,bpm,position').eq('setlist_id',activeSetlist.id).order('position');if(data)setSetlistSongs(data as SetlistSong[])}else{setSetlistSongs(reordered.map((song,index)=>({...song,position:index}))) }setBusy(false)}
  async function duplicateSetlist(item:Setlist){if(!session?.user||busy)return;const suggested=item.title+' (cópia)';const title=window.prompt('Nome do novo setlist:',suggested);if(title===null)return;if(!title.trim()){setNotice('O nome do setlist não pode ficar vazio.');return}setBusy(true);setNotice('');try{const {data:newList,error:createError}=await supabase.from('setlists').insert({user_id:session.user.id,title:title.trim(),event_date:item.event_date}).select('id,title,event_date,created_at').single();if(createError||!newList)throw createError||new Error('Não foi possível criar a cópia.');const {data:originalSongs,error:songsError}=await supabase.from('setlist_songs').select('id,original_song_id,title,artist,reference_version,youtube_url,musical_key,bpm,position').eq('setlist_id',item.id).order('position');if(songsError)throw songsError;const originals=(originalSongs||[]) as SetlistSong[];if(originals.length){const {data:copiedSongs,error:copySongsError}=await supabase.from('setlist_songs').insert(originals.map(song=>({setlist_id:newList.id,original_song_id:song.original_song_id,title:song.title,artist:song.artist,reference_version:song.reference_version,youtube_url:song.youtube_url,musical_key:song.musical_key,bpm:song.bpm,position:song.position}))).select('id,position');if(copySongsError)throw copySongsError;const ids=(copiedSongs||[]).sort((a,b)=>a.position-b.position);const {data:allSections,error:sectionsError}=await supabase.from('setlist_song_sections').select('setlist_song_id,section_type,section_number,position,repeat_count,notes').in('setlist_song_id',originals.map(song=>song.id));if(sectionsError)throw sectionsError;const sectionRows=(allSections||[]).flatMap(section=>{const oldIndex=originals.findIndex(song=>song.id===section.setlist_song_id);const newSong=ids[oldIndex];return newSong?[{setlist_song_id:newSong.id,section_type:section.section_type,section_number:section.section_number,position:section.position,repeat_count:section.repeat_count,notes:section.notes}]:[]});if(sectionRows.length){const {error:copySectionsError}=await supabase.from('setlist_song_sections').insert(sectionRows);if(copySectionsError)throw copySectionsError}}setNotice('Setlist duplicado com sucesso.');await loadSetlists()}catch(err){setNotice('Não foi possível duplicar o setlist: '+(err instanceof Error?err.message:'erro inesperado'))}finally{setBusy(false)}}
  async function createSetlist(e:FormEvent<HTMLFormElement>){e.preventDefault();if(!session?.user)return;setBusy(true);setNotice('');const {error}=await supabase.from('setlists').insert({user_id:session.user.id,title:setlistTitle.trim(),event_date:setlistDate||null});if(error)setNotice('Não foi possível criar o setlist: '+error.message);else{setSetlistTitle('');setSetlistDate('');setSetlistModal(false);setNotice('Setlist criado com sucesso.');await loadSetlists()}setBusy(false)}
  async function loadSections(songId:string){const {data,error}=await supabase.from('song_sections').select('id,song_id,section_type,section_number,position,repeat_count,notes').eq('song_id',songId).order('position')
    if(error)setNotice('Erro ao carregar mapa musical: '+error.message);else{setSections((data||[]) as Section[]);setDeletedSectionIds([])}}
  async function submitAuth(e:FormEvent<HTMLFormElement>){e.preventDefault();setBusy(true);setNotice('')
    try{if(mode==='signup'){const {error}=await supabase.auth.signUp({email,password});if(error)throw error;setNotice('Cadastro enviado! Confirme seu e-mail. Seu acesso ficará pendente até aprovação.')}
      else{const {error}=await supabase.auth.signInWithPassword({email,password});if(error)throw error}}
    catch(err){setNotice(err instanceof Error?err.message:'Não foi possível concluir.')}finally{setBusy(false)}}
  async function googleLogin(){setBusy(true);setNotice('');const {error}=await supabase.auth.signInWithOAuth({provider:'google',options:{redirectTo:window.location.origin}});if(error){setNotice(error.message);setBusy(false)}}
  async function logout(){await supabase.auth.signOut();setProfile(null);setSelected(null);setNotice('')}
  function startNew(){setEditing(null);setForm(EMPTY_FORM);setModalOpen(true);setNotice('')}
  function startEdit(song:Song){setSongDetailOpen(false);setModalOpen(true);setEditing(song);setForm({title:song.title,artist:song.artist,reference_version:song.reference_version||'',youtube_url:song.youtube_url||'',original_key:song.original_key||'',original_bpm:song.original_bpm?.toString()||''});setNotice('')}
  async function saveSong(e:FormEvent<HTMLFormElement>){e.preventDefault();setBusy(true);setNotice('')
    const payload={title:form.title.trim(),artist:form.artist.trim(),reference_version:form.reference_version.trim()||null,youtube_url:form.youtube_url.trim()||null,original_key:form.original_key.trim()||null,original_bpm:form.original_bpm?Number(form.original_bpm):null,updated_at:new Date().toISOString()}
    const result=editing?await supabase.from('songs').update(payload).eq('id',editing.id):await supabase.from('songs').insert({...payload,created_by:session?.user.id})
    if(result.error)setNotice('Não foi possível salvar: '+result.error.message)
    else{await loadSongs();setEditing(null);setModalOpen(false);setSelected(editing?.id||null);setNotice(editing?'Música atualizada.':'Música adicionada à biblioteca.')}
    setBusy(false)}
  async function deleteSong(song:Song){if(!window.confirm('Excluir “'+song.title+'” da biblioteca?'))return
    const {error}=await supabase.from('songs').delete().eq('id',song.id)
    if(error)setNotice('Não foi possível excluir: '+error.message);else{setSongs(prev=>prev.filter(s=>s.id!==song.id));if(selected===song.id){setSelected(null);setSections([])}setNotice('Música excluída.')}}
  async function persistSectionOrder(ordered:Section[]){
    setSections(ordered.map((section,index)=>({...section,position:index})))
    setNotice('Alterações no mapa pendentes. Clique em Salvar alterações para gravar na biblioteca.')
    return true
  }
  async function reorderSongSections(fromIndex:number,toIndex:number){
    if(fromIndex===toIndex||fromIndex<0||toIndex<0||toIndex>=sections.length)return
    const ordered=[...sections];const [moved]=ordered.splice(fromIndex,1);ordered.splice(toIndex,0,moved)
    await persistSectionOrder(ordered)
  }
  async function createSectionAt(index:number){
    if(!selected)return
    const type=sectionType
    const number=sectionNumber?Number(sectionNumber):Math.max(0,...sections.filter(section=>section.section_type===type).map(section=>section.section_number))+1
    const draft:Section={id:'draft-'+crypto.randomUUID(),song_id:selected,section_type:type,section_number:number,position:index,repeat_count:1,notes:null}
    const ordered=[...sections];ordered.splice(Math.max(0,Math.min(index,ordered.length)),0,draft)
    await persistSectionOrder(ordered);setSectionNumber('')
  }
  async function addSection(e:FormEvent<HTMLFormElement>){e.preventDefault();await createSectionAt(sections.length)}
  function updateSetlistSection(id:string,notes:string){setLiveSections(prev=>prev.map(section=>section.id===id?{...section,notes}:section))}
  async function removeSetlistSection(section:LiveSection){
    if(!window.confirm('Excluir "'+section.section_type+' '+section.section_number+'" somente deste setlist? A Biblioteca geral não será alterada.'))return
    setBusy(true);setNotice('')
    try{
      const {error}=await supabase.from('setlist_song_sections').delete().eq('id',section.id).eq('setlist_song_id',section.setlist_song_id)
      if(error)throw error
      setLiveSections(prev=>prev.filter(item=>item.id!==section.id))
      setNotice('Sessão removida somente deste setlist. A Biblioteca geral permanece inalterada.')
    }catch(err){setNotice('Não foi possível excluir a sessão deste setlist: '+(err instanceof Error?err.message:'erro inesperado'))}
    finally{setBusy(false)}
  }
  async function updateSectionRepeat(id:string,repeat_count:number){const value=Math.max(1,Math.min(99,Math.floor(repeat_count)||1));setSections(prev=>prev.map(section=>section.id===id?{...section,repeat_count:value}:section))}
  async function updateSetlistRepeat(id:string,repeat_count:number){const value=Math.max(1,Math.min(99,Math.floor(repeat_count)||1));setLiveSections(prev=>prev.map(section=>section.id===id?{...section,repeat_count:value}:section))}
  async function removeSection(id:string){
    const section=sections.find(item=>item.id===id)
    if(!section)return
    if(!id.startsWith('draft-'))setDeletedSectionIds(prev=>prev.includes(id)?prev:[...prev,id])
    const remaining=sections.filter(item=>item.id!==id)
    setSections(remaining.map((item,index)=>({...item,position:index})))
    setNotice('Seção removida da edição. Clique em Salvar alterações para confirmar.')
  }
  async function saveLibrarySections(){
    if(!selected)return
    setBusy(true);setNotice('')
    try{
      for(let index=0;index<sections.length;index++){
        const section=sections[index]
        const payload={song_id:selected,section_type:section.section_type,section_number:section.section_number,position:index,repeat_count:Math.max(1,Math.min(99,Math.floor(section.repeat_count)||1)),notes:section.notes?.trim()||null}
        const result=section.id.startsWith('draft-')
          ?await supabase.from('song_sections').insert(payload)
          :await supabase.from('song_sections').update(payload).eq('id',section.id)
        if(result.error)throw result.error
      }
      if(deletedSectionIds.length){
        const {error}=await supabase.from('song_sections').delete().in('id',deletedSectionIds)
        if(error)throw error
      }
      setDeletedSectionIds([])
      await loadSections(selected)
      setNotice('Mapa geral da biblioteca salvo com sucesso.')
    }catch(err){setNotice('Não foi possível salvar o mapa da biblioteca: '+(err instanceof Error?err.message:'erro inesperado'))}
    finally{setBusy(false)}
  }
  async function saveSetlistSections(songId:string){
    const parts=liveSections.filter(section=>section.setlist_song_id===songId)
    setBusy(true);setNotice('')
    try{
      const savedParts:LiveSection[]=[]
      for(const section of parts){
        const {data,error}=await supabase.from('setlist_song_sections')
          .update({
            repeat_count:Math.max(1,Math.min(99,Math.floor(section.repeat_count)||1)),
            notes:section.notes?.trim()||null
          })
          .eq('id',section.id)
          .select('id,setlist_song_id,section_type,section_number,position,repeat_count,notes')
          .single()
        if(error)throw error
        if(!data)throw new Error('O banco não retornou a seção atualizada.')
        savedParts.push(data as LiveSection)
      }
      setLiveSections(prev=>prev.map(section=>savedParts.find(saved=>saved.id===section.id)||section))
      setNotice('Mapa e comentários salvos somente neste setlist. As anotações também estarão disponíveis no Play ao Vivo.')
    }catch(err){setNotice('Não foi possível salvar as alterações deste setlist: '+(err instanceof Error?err.message:'erro inesperado'))}
    finally{setBusy(false)}
  }
  const filtered=useMemo(()=>songs.filter(s=>(s.title+' '+s.artist).toLowerCase().includes(search.toLowerCase())&&(!keyFilter||s.original_key===keyFilter)&&(!bpmFilter||(s.original_bpm??0)>=Number(bpmFilter))),[songs,search,keyFilter,bpmFilter])
  const current=songs.find(s=>s.id===selected)||null
  if(loading)return <main className="app-shell"><p className="loading">Carregando ONDA DM...</p></main>
  if(session&&approved&&liveMode&&activeSetlist)return <main className="live-screen">
    <header className="live-screen-header">
      <div className="live-screen-brand"><span className="live-indicator"/> AO VIVO <span className="live-setlist-name">{activeSetlist.title}</span></div>
      <button type="button" className="live-exit-button" onClick={()=>setLiveMode(false)}>Sair do ao vivo <X size={15}/></button>
      <nav className="live-song-nav" aria-label="Navegação das músicas">
        {setlistSongs.map((song,i)=><a key={song.id} href={'#live-song-'+song.id} className="live-song-nav-item"><span>{String(i+1).padStart(2,'0')}</span>{song.title}</a>)}
      </nav>
    </header>
    {notice&&<p className="live-notice" role="status">{notice}</p>}
    {liveLoading&&<p className="live-loading">Carregando mapas musicais...</p>}
    <div className="live-screen-content">
      {setlistSongs.map((song,i)=>{const parts=liveSections.filter(s=>s.setlist_song_id===song.id);return <article className="live-screen-song" id={'live-song-'+song.id} key={song.id}>
        <div className="live-screen-song-heading">
          <span className="live-screen-song-number">{String(i+1).padStart(2,'0')}</span>
          <div className="live-screen-song-title"><h1>{song.title}</h1><p>{song.artist}{song.reference_version?' · '+song.reference_version:''}</p></div>
          <div className="live-screen-meta"><span>{song.musical_key||'Tom —'}</span><span>{song.bpm?song.bpm+' BPM':'BPM —'}</span></div>
        </div>
        {parts.length?<div className="live-screen-map">{parts.map(section=><section className="live-screen-section" key={section.id}><h2>{section.section_type} <small>{section.section_number}</small> <em className="section-repeat-badge">{section.repeat_count||1}X</em></h2>{section.notes?<p>{section.notes}</p>:<p className="live-screen-no-notes">Sem anotação</p>}</section>)}</div>:<p className="live-screen-no-map">Mapa musical não cadastrado para esta música.</p>}
      </article>})}
    </div>
  </main>
  return <main className="app-shell">
    <header className="topbar"><a className="brand" href="/" onClick={event=>{event.preventDefault();setPage('library');setActiveSetlist(null);setLiveMode(false);setSelected(null);setNotice('')}} aria-label="ONDA Sounds — ir para a Biblioteca"><span className="brand-logo-frame"><img className="brand-logo" src="/onda-sounds-logo-mask.png" alt="Igreja Onda"/></span></a><span className="connection"><Wifi size={14}/> Acesso pela web</span></header>
    {!session?<section className="auth-layout"><div className="welcome auth-welcome"><p className="eyebrow">GESTÃO MUSICAL</p><h1>Seu repertório.<br/><span>Em perfeita sintonia.</span></h1><p className="intro">Biblioteca compartilhada, mapas musicais e setlists em um só lugar.</p></div><section className="auth-card"><div className="auth-tabs"><button className={mode==='login'?'tab active':'tab'} onClick={()=>{setMode('login');setNotice('')}}>Entrar</button><button className={mode==='signup'?'tab active':'tab'} onClick={()=>{setMode('signup');setNotice('')}}>Criar conta</button></div><h2>{mode==='login'?'Bem-vindo de volta':'Solicitar acesso'}</h2><p className="form-hint">{mode==='login'?'Entre com seu e-mail e senha.':'Novos cadastros precisam ser aprovados por um administrador.'}</p><form onSubmit={submitAuth}><label htmlFor="email">E-mail</label><input id="email" type="email" autoComplete="email" value={email} onChange={e=>setEmail(e.target.value)} required/><label htmlFor="password">Senha</label><input id="password" type="password" autoComplete={mode==='login'?'current-password':'new-password'} minLength={6} value={password} onChange={e=>setPassword(e.target.value)} required/><button className="primary-button" type="submit" disabled={busy}>{busy?'Aguarde...':mode==='login'?'Entrar':'Criar cadastro'} <ArrowRight size={16}/></button></form><div className="or-divider"><span>ou</span></div><button className="google-button" type="button" onClick={googleLogin} disabled={busy}><span className="google-g">G</span> Continuar com Google</button>{notice&&<p className="notice" role="status">{notice}</p>}</section></section>
    :!approved?<section className="dashboard"><div className="pending-card"><ShieldCheck size={28}/><h2>Cadastro recebido</h2><p>Seu usuário está aguardando aprovação de um administrador.</p><span className="status">Status: {profile?.status??'perfil não encontrado'}</span><button className="logout-button" onClick={logout}>Sair</button></div></section>
    :<section className="workspace">
      <aside className="sidebar"><div className="side-label">ESPAÇO DE TRABALHO</div><button className={page==='library'?'nav-item active':'nav-item'} onClick={()=>{setPage('library');setNotice('')}}><BookOpen size={17}/> Biblioteca</button><button type="button" className={page==='setlists'?'nav-item active':'nav-item'} onClick={()=>{setNotice('');setPage('setlists');void loadSetlists()}}><ListMusic size={17}/> Meus sets</button><button type="button" className={page==='metronome'?'nav-item active':'nav-item'} onClick={()=>{setMetronomeInitialBpm(80);setPage('metronome')}}><Timer size={17}/> Metrônomo</button>{profile?.role==='admin'&&<button type="button" className={page==='admin'?'nav-item active':'nav-item'} onClick={()=>{setNotice('');setPage('admin');void loadAdminUsers()}}><ShieldCheck size={17}/> Administração</button>}{profile?.role==='admin'&&<button type="button" className={page==='ai-studio'?'nav-item active':'nav-item'} onClick={()=>{setNotice('');setPage('ai-studio')}}><Music2 size={17}/> Estúdio IA</button>}<div className="sidebar-bottom"><div className="user-email">{profile.email}</div><button className="logout-button" onClick={logout}><LogOut size={15}/> Sair</button></div></aside>
      <div className="library-main">{page==='admin'?<section className="admin-page"><div className="page-heading"><div><p className="eyebrow">CONTROLE DE ACESSO</p><h1>Adminis<span>tração.</span></h1><p className="intro">Gerencie aprovações, permissões e acesso dos usuários.</p></div><div className="page-heading-actions"><button type="button" className="primary-button" onClick={()=>{setNotice('');setPage('ai-studio')}}><Music2 size={15}/> Abrir Estúdio IA</button><button type="button" className="secondary-button" onClick={()=>void loadAdminUsers()} disabled={adminLoading}><RefreshCw size={15}/> Atualizar</button></div></div>{notice&&<p className="notice">{notice}</p>}<div className="admin-summary"><div><Users size={18}/><strong>{adminUsers.length}</strong><span>Usuários</span></div><div><UserCheck size={18}/><strong>{adminUsers.filter(u=>u.status==='approved'||u.status==='active').length}</strong><span>Ativos</span></div><div><Ban size={18}/><strong>{adminUsers.filter(u=>u.status==='pending').length}</strong><span>Pendentes</span></div></div><div className="admin-user-list">{adminLoading?<p className="muted">Carregando usuários...</p>:adminUsers.map(user=><article className="admin-user-card" key={user.id}><div className="admin-user-main"><div className="admin-avatar"><Users size={17}/></div><div className="admin-user-copy"><strong>{user.email||'E-mail não informado'}</strong><span>{user.role==='admin'?'Administrador':'Usuário'} · {user.status}</span></div><span className={'admin-status '+(user.status==='approved'||user.status==='active'?'is-active':user.status==='blocked'?'is-blocked':'is-pending')}>{user.status==='approved'||user.status==='active'?'Ativo':user.status==='blocked'?'Bloqueado':'Pendente'}</span></div><div className="admin-user-actions">{(user.status==='pending'||user.status==='blocked')&&<button type="button" className="secondary-button" disabled={busy} onClick={()=>void updateAdminUser(user,{status:'approved'})}><UserCheck size={14}/> Aprovar / liberar</button>}{(user.status==='approved'||user.status==='active')&&<button type="button" className="secondary-button" disabled={busy||user.id===session?.user.id} onClick={()=>void updateAdminUser(user,{status:'blocked'},'Suspender o acesso de '+user.email+'?')}><Ban size={14}/> Suspender</button>}{user.role!=='admin'?<button type="button" className="secondary-button" disabled={busy} onClick={()=>void updateAdminUser(user,{role:'admin'},'Promover '+user.email+' a administrador?')}><UserCog size={14}/> Tornar admin</button>:<button type="button" className="secondary-button" disabled={busy||user.id===session?.user.id} onClick={()=>void updateAdminUser(user,{role:'user'},'Retirar a permissão de administrador de '+user.email+'?')}><UserX size={14}/> Retirar admin</button>}<button type="button" className="icon-button danger" title="Excluir usuário" disabled={busy||user.id===session?.user.id} onClick={()=>void deleteAdminUser(user)}><Trash2 size={15}/></button></div></article>)}{!adminLoading&&adminUsers.length===0&&<div className="empty-state"><Users size={26}/><strong>Nenhum usuário encontrado</strong></div>}</div></section>:page==='ai-studio'?<AiSongMapStudio onBack={()=>setPage('library')}/>:page==='library'?<><div className="page-heading"><div><p className="eyebrow">BIBLIOTECA COMPARTILHADA</p><h1>Biblioteca <span>musical.</span></h1><p className="intro">Encontre, organize e mantenha as músicas do repertório.</p></div><div className="page-heading-actions"><button type="button" className="secondary-button" onClick={()=>void loadSongs()} disabled={busy}><RefreshCw size={15}/> Atualizar biblioteca</button><button className="primary-button add-song" onClick={startNew}><Plus size={17}/> Nova música</button></div></div>
      {notice&&<p className="notice">{notice}</p>}
      <div className="library-tools"><div className="search-box"><Search size={17}/><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Buscar por música ou artista..."/></div><select value={keyFilter} onChange={e=>setKeyFilter(e.target.value)}><option value="">Todos os tons</option>{['C','C#','Db','D','D#','Eb','E','F','F#','Gb','G','G#','Ab','A','A#','Bb','B'].map(k=><option key={k}>{k}</option>)}</select><select value={bpmFilter} onChange={e=>setBpmFilter(e.target.value)}><option value="">Qualquer BPM</option><option value="60">60+ BPM</option><option value="80">80+ BPM</option><option value="100">100+ BPM</option><option value="120">120+ BPM</option></select></div>
      <div className="library-count">{filtered.length} {filtered.length===1?'música':'músicas'} {busy?'· atualizando':''}</div>
      <div className="library-layout"><div className="song-list">{filtered.map(song=><button key={song.id} className={selected===song.id?'song-row selected':'song-row'} onClick={()=>{setSelected(song.id);setSections([]);setSongDetailOpen(true);void loadSections(song.id)}}>{youtubeThumbnail(song.youtube_url)?<img className="song-row-thumb" src={youtubeThumbnail(song.youtube_url)!} alt="" loading="lazy"/>:<span className="song-row-icon"><Music size={17}/></span>}<span className="song-row-copy"><strong>{song.title}</strong><small>{song.artist}</small></span><span className="song-row-meta">{song.original_key||'—'}{song.original_bpm?' · '+song.original_bpm+' BPM':''}</span><ChevronRight size={15}/></button>)}{filtered.length===0&&<div className="empty-state"><Music size={25}/><strong>Nenhuma música encontrada</strong><span>Experimente mudar a busca ou cadastre uma música.</span></div>}</div></div>
      {songDetailOpen&&current&&<div className="song-modal-backdrop" onMouseDown={e=>{if(e.target===e.currentTarget)setSongDetailOpen(false)}}><section className="song-detail song-detail-modal" role="dialog" aria-modal="true" aria-label={'Mapa musical: '+current.title}><div className="detail-modal-toolbar"><button className="secondary-button" onClick={()=>setSongDetailOpen(false)}>← Voltar à biblioteca</button><button className="icon-button" aria-label="Fechar" onClick={()=>setSongDetailOpen(false)}><X size={17}/></button></div><div className="detail-top"><div><p className="eyebrow">DETALHES DA MÚSICA</p><h2>{current.title}</h2><p className="artist-name">{current.artist}</p></div><div className="detail-actions"><button className="icon-button" title="Editar música" onClick={()=>startEdit(current)}><Pencil size={16}/></button><button className="icon-button danger" title="Excluir música" onClick={()=>{void deleteSong(current);setSongDetailOpen(false)}}><Trash2 size={16}/></button></div></div><div className="song-facts"><div><small>TOM ORIGINAL</small><strong>{current.original_key||'—'}</strong></div><div><small>BPM ORIGINAL</small><strong>{current.original_bpm||'—'}</strong></div></div>{current.reference_version&&<p className="detail-line"><strong>Versão:</strong> {current.reference_version}</p>}{current.youtube_url&&<a className="youtube-link" href={current.youtube_url} target="_blank" rel="noreferrer"><Play size={16}/> Abrir referência no YouTube</a>}<div className="section-heading"><div><p className="eyebrow">ESTRUTURA</p><h3>Mapa musical</h3></div></div><div className="section-list">{sections.map((s,index)=><article className="section-card" key={s.id} draggable={!busy} onDragStart={event=>{setDraggingSongSection(index);event.dataTransfer.effectAllowed='move';event.dataTransfer.setData('text/plain',String(index))}} onDragOver={event=>{if(!busy)event.preventDefault()}} onDrop={event=>{event.preventDefault();const from=Number(event.dataTransfer.getData('text/plain'));if(Number.isInteger(from))void reorderSongSections(from,index);setDraggingSongSection(null)}} onDragEnd={()=>setDraggingSongSection(null)} style={{opacity:draggingSongSection===index?0.55:1}}><div className="section-card-head"><span title="Arraste para reorganizar" style={{display:'inline-flex',alignItems:'center',cursor:'grab',marginRight:8,color:'#9b94ae'}}><GripVertical size={16}/></span><strong>{s.section_type} {s.section_number}</strong><label className="section-repeat-control">Repetições <input aria-label={'Repetições de '+s.section_type+' '+s.section_number} type="number" min="1" max="99" value={s.repeat_count||1} onChange={e=>{const value=Number(e.target.value);setSections(prev=>prev.map(item=>item.id===s.id?{...item,repeat_count:value}:item))}} onBlur={e=>void updateSectionRepeat(s.id,Number(e.target.value))}/><span>X</span></label><button className="icon-button danger" title="Remover seção" onClick={()=>void removeSection(s.id)} disabled={busy}><X size={15}/></button></div><textarea className="library-section-notes" value={s.notes||""} placeholder="Comentário do mapa geral..." onChange={e=>setSections(prev=>prev.map(item=>item.id===s.id?{...item,notes:e.target.value}:item))}/><button type="button" className="secondary-button" disabled={busy} onClick={()=>void createSectionAt(index+1)}><Plus size={13}/> Inserir seção abaixo</button></article>)}{sections.length===0&&<p className="muted">Esta música ainda não tem seções no mapa.</p>}</div><button type="button" className="primary-button section-save-button" onClick={()=>void saveLibrarySections()} disabled={busy}><Save size={15}/>{busy?"Salvando...":"Salvar alterações do mapa"}</button><form className="add-section-form" onSubmit={addSection}><h4>Adicionar seção</h4><div className="section-form-row"><select value={sectionType} onChange={e=>setSectionType(e.target.value)}>{SECTION_TYPES.map(t=><option key={t}>{t}</option>)}</select><input type="number" min="1" placeholder="Nº automático" value={sectionNumber} onChange={e=>setSectionNumber(e.target.value)}/></div><button className="secondary-button" type="submit" disabled={busy}><Plus size={15}/> Adicionar ao final</button></form></section></div>}</>:page==='metronome'?<Metronome initialBpm={metronomeInitialBpm} onBack={()=>setPage(activeSetlist?'setlists':'library')}/>:<div className="setlists-page"><div className="page-heading"><div><p className="eyebrow">SEU REPERTÓRIO</p><h1>Meus <span>setlists.</span></h1><p className="intro">Organize as músicas de cada culto ou evento.</p></div><button className="primary-button add-song" onClick={()=>setSetlistModal(true)}><Plus size={17}/> Novo setlist</button></div>{notice&&<p className="notice">{notice}</p>}{activeSetlist&&liveMode?<div className="live-play"><div className="live-play-top"><div><p className="eyebrow">MODO DE EXECUÇÃO</p><h2>{activeSetlist.title}</h2><span>{setlistSongs.length} músicas · Mapas completos</span>{liveLoading&&<span>Carregando mapas...</span>}</div><button className="secondary-button" onClick={()=>setLiveMode(false)}>← Voltar ao setlist</button></div><div className="live-play-layout"><nav className="live-index"><p className="eyebrow">ÍNDICE</p>{setlistSongs.map((song,i)=><a key={song.id} href={'#live-song-'+song.id}><span>{String(i+1).padStart(2,'0')}</span><strong>{song.title}</strong></a>)}</nav><div className="live-content">{setlistSongs.map((song,i)=>{const parts=liveSections.filter(s=>s.setlist_song_id===song.id);return <article className="live-song" id={'live-song-'+song.id} key={song.id}><header className="live-song-heading"><div><span className="live-song-number">{String(i+1).padStart(2,'0')}</span><div><h3>{song.title}</h3><p>{song.artist}{song.reference_version?' · '+song.reference_version:''}</p></div></div><div className="live-song-meta"><span>{song.musical_key||'Tom —'}</span><span>{song.bpm?song.bpm+' BPM':'BPM —'}</span></div></header>{parts.length?<div className="live-map">{parts.map(section=><section className="live-map-section" key={section.id}><h4>{section.section_type} <small>{section.section_number}</small> <em className="section-repeat-badge">{section.repeat_count||1}X</em></h4>{section.notes?<p>{section.notes}</p>:<p className="live-no-notes">Sem anotação</p>}</section>)}</div>:<p className="live-no-map">Mapa musical não cadastrado para esta música.</p>}</article>})}</div></div></div>:null}{activeSetlist&&!liveMode?<div className="setlist-detail-page"><div className="setlist-detail-toolbar"><button className="secondary-button" onClick={()=>{setActiveSetlist(null);setNotice('');void loadSetlists()}}>← Voltar aos setlists</button><button type="button" className="primary-button live-play-button" disabled={setlistSongs.length===0} onClick={()=>void enterLiveMode()}><Play size={16}/> Play ao vivo</button></div><div className="setlist-detail-heading"><div><p className="eyebrow">SETLIST</p><h2>{activeSetlist.title}</h2><p className="intro">{activeSetlist.event_date?new Date(activeSetlist.event_date+'T12:00:00').toLocaleDateString('pt-BR'):'Data não definida'}</p></div></div><h3 className="setlist-section-title">Músicas do setlist ({setlistSongs.length})</h3>{setlistSongs.length===0?<p className="muted">Ainda não há músicas neste setlist. Adicione pela biblioteca abaixo.</p>:<div className="setlist-song-list">{setlistSongs.map((item,index)=><article className="setlist-song-row setlist-song-accordion" key={item.id} onDragOver={e=>{if(!busy)e.preventDefault()}} onDrop={e=>{e.preventDefault();const from=Number(e.dataTransfer.getData('text/plain'));if(Number.isInteger(from))void reorderSetlistSongs(from,index)}}><button type="button" className="setlist-drag-handle" title="Arraste para reorganizar" aria-label={'Arrastar '+item.title+' para reorganizar'} draggable={!busy} onDragStart={e=>{e.dataTransfer.effectAllowed='move';e.dataTransfer.setData('text/plain',String(index))}}><GripVertical size={19}/></button><span className="setlist-song-number">{index+1}</span><div className="setlist-card-copy"><button type="button" className="setlist-song-summary" aria-expanded={expandedSetlistSong===item.id} onClick={()=>setExpandedSetlistSong(prev=>prev===item.id?null:item.id)}>{youtubeThumbnail(item.youtube_url)&&<img className="song-row-thumb" src={youtubeThumbnail(item.youtube_url)!} alt="" loading="lazy"/>}<span><strong>{item.title}</strong><small>{item.artist}</small><small>{item.musical_key||'Tom —'} · {item.bpm?item.bpm+' BPM':'BPM —'}</small></span><ChevronRight className={expandedSetlistSong===item.id?'setlist-expand-icon expanded':'setlist-expand-icon'} size={18}/></button>{expandedSetlistSong===item.id&&<div className="setlist-song-expanded"><div className="setlist-song-map">{liveSections.filter(section=>section.setlist_song_id===item.id).map(section=><div className="setlist-section-note" key={section.id}><strong>{section.section_type} {section.section_number}</strong><label className="section-repeat-control">Repetições <input type="number" min="1" max="99" value={section.repeat_count||1} onChange={e=>void updateSetlistRepeat(section.id,Number(e.target.value))}/><span>X</span></label><textarea value={section.notes||""} placeholder="Anotação exclusiva deste setlist..." onChange={event=>void updateSetlistSection(section.id,event.target.value)}/><button type="button" className="icon-button danger" title="Excluir sessão somente deste setlist" aria-label={'Excluir '+section.section_type+' '+section.section_number+' deste setlist'} disabled={busy} onClick={()=>void removeSetlistSection(section)}><Trash2 size={14}/></button></div>)}{liveSections.filter(section=>section.setlist_song_id===item.id).length===0&&<p className="muted">Esta música ainda não tem sessões no mapa deste setlist.</p>}</div><div className="setlist-song-expanded-actions"><button type="button" className="primary-button" onClick={()=>void saveSetlistSections(item.id)} disabled={busy}><Save size={14}/>{busy?'Salvando...':'Salvar mapa e comentários'}</button><button type="button" className="secondary-button setlist-metronome-button" onClick={()=>{setMetronomeInitialBpm(item.bpm||80);setPage('metronome')}}><Timer size={14}/> Metrônomo</button></div><div className="setlist-edit-fields"><label>Tom<select value={item.musical_key||''} onChange={e=>void updateSetlistSong(item.id,{musical_key:e.target.value||null})}><option value="">—</option>{['C','C#','Db','D','D#','Eb','E','F','F#','Gb','G','G#','Ab','A','A#','Bb','B'].map(k=><option key={k} value={k}>{k}</option>)}</select></label><label>BPM<input type="number" min="1" max="300" defaultValue={item.bpm??''} placeholder="—" onBlur={e=>{const v=e.target.value.trim();const n=v?Number(v):null;if(n!==item.bpm)void updateSetlistSong(item.id,{bpm:n})}}/></label></div></div>}</div><button type="button" className="icon-button danger" title="Remover música" onClick={()=>removeSetlistSong(item)}><Trash2 size={15}/></button></article>)}</div>}<h3 className="setlist-section-title">Adicionar músicas da biblioteca</h3><div className="setlist-song-list">{songs.map(song=><article className="setlist-song-row" key={song.id}><div className="setlist-card-copy"><strong>{song.title}</strong><span>{song.artist} · {song.original_key||'Tom —'} · {song.original_bpm? song.original_bpm+' BPM':'BPM —'}</span></div><button className="secondary-button" disabled={busy||setlistSongs.some(s=>s.original_song_id===song.id)} onClick={()=>void addSongToSetlist(song)}>{setlistSongs.some(s=>s.original_song_id===song.id)?'Adicionada':<><Plus size={14}/> Adicionar</>}</button></article>)}{songs.length===0&&<p className="muted">A biblioteca ainda está vazia.</p>}</div></div>:<div className="setlist-grid">{setlists.map(item=><article className="setlist-card" key={item.id}><button type="button" className="setlist-card-open" onClick={()=>void openSetlist(item)}><div className="setlist-card-icon"><ListMusic size={19}/></div><div className="setlist-card-copy"><strong>{item.title}</strong><span>{item.event_date?new Date(item.event_date+'T12:00:00').toLocaleDateString('pt-BR'):'Data não definida'}</span></div><span className="setlist-arrow">›</span></button><button type="button" className="icon-button setlist-duplicate-button" title="Duplicar setlist" aria-label={'Duplicar '+item.title} disabled={busy} onClick={()=>void duplicateSetlist(item)}><Copy size={15}/></button></article>)}{setlists.length===0&&<div className="empty-state setlist-empty"><ListMusic size={28}/><strong>Você ainda não tem setlists</strong><span>Crie seu primeiro setlist para organizar as músicas de um evento.</span></div>}</div>}</div>}</div>
    </section>}
    {setlistModal&&<div className="modal-backdrop" role="presentation"><section className="edit-modal setlist-modal"><div className="modal-heading"><div><p className="eyebrow">NOVO SETLIST</p><h2>Criar setlist</h2></div><button className="icon-button" onClick={()=>setSetlistModal(false)}><X size={18}/></button></div><form onSubmit={createSetlist}><label>Nome do setlist *</label><input value={setlistTitle} onChange={e=>setSetlistTitle(e.target.value)} placeholder="Ex.: Culto de domingo" required/><label>Data do evento</label><input type="date" value={setlistDate} onChange={e=>setSetlistDate(e.target.value)}/><div className="modal-actions"><button type="button" className="secondary-button" onClick={()=>setSetlistModal(false)}>Cancelar</button><button type="submit" className="primary-button" disabled={busy}><Save size={16}/>{busy?'Criando...':'Criar setlist'}</button></div></form></section></div>}{modalOpen&&<div className="modal-backdrop" role="presentation"><section className="edit-modal"><div className="modal-heading"><div><p className="eyebrow">{editing?'EDITAR':'NOVA' } MÚSICA</p><h2>{editing?'Editar música':'Adicionar à biblioteca'}</h2></div><button className="icon-button" onClick={()=>setModalOpen(false)}><X size={18}/></button></div><form onSubmit={saveSong}><label>Título *</label><input value={form.title} onChange={e=>setForm({...form,title:e.target.value})} required/><label>Artista / Ministério *</label><input value={form.artist} onChange={e=>setForm({...form,artist:e.target.value})} required/><label>Versão de referência</label><input value={form.reference_version} onChange={e=>setForm({...form,reference_version:e.target.value})} placeholder="Ex.: versão ao vivo / álbum"/><label>Link do YouTube</label><input type="url" value={form.youtube_url} onChange={e=>setForm({...form,youtube_url:e.target.value})} placeholder="https://youtube.com/..."/><div className="modal-fields"><div><label>Tom original</label><select value={form.original_key} onChange={e=>setForm({...form,original_key:e.target.value})}><option value="">Selecione</option>{['C','C#','Db','D','D#','Eb','E','F','F#','Gb','G','G#','Ab','A','A#','Bb','B'].map(k=><option key={k}>{k}</option>)}</select></div><div><label>BPM original</label><input type="number" min="1" max="300" value={form.original_bpm} onChange={e=>setForm({...form,original_bpm:e.target.value})} placeholder="Ex.: 74"/></div></div><div className="modal-actions"><button type="button" className="secondary-button" onClick={()=>{setModalOpen(false);setEditing(null);setForm(EMPTY_FORM)}}>Cancelar</button><button type="submit" className="primary-button" disabled={busy}><Save size={16}/>{busy?'Salvando...':'Salvar música'}</button></div></form></section></div>}
    <footer className="footer"><span className="footer-dot"/> ONDA DM <span>•</span> Primeira versão em desenvolvimento</footer>
  </main>
}
