import { createClient } from "https://esm.sh/@supabase/supabase-js@2"

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
}
type Section = { section_type: string; section_number?: number; notes?: string | null; confidence?: string }
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { ...corsHeaders, "Content-Type": "application/json" },
})
function videoId(value: string): string | null {
  try {
    const url = new URL(value)
    const host = url.hostname.replace(/^www\./, "")
    let id = ""
    if (host === "youtu.be") id = url.pathname.split("/").filter(Boolean)[0] || ""
    else if (["youtube.com", "m.youtube.com", "music.youtube.com"].includes(host)) {
      id = url.searchParams.get("v") || url.pathname.match(/^\/(?:embed|shorts|live)\/([^/?]+)/)?.[1] || ""
    }
    return /^[A-Za-z0-9_-]{11}$/.test(id) ? id : null
  } catch { return null }
}
Deno.serve(async req => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders })
  try {
    const authorization = req.headers.get("Authorization")
    if (!authorization) return json({ error: "Não autenticado." }, 401)
    const url = Deno.env.get("SUPABASE_URL")!
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
    const callerClient = createClient(url, anonKey, { global: { headers: { Authorization: authorization } } })
    const { data: { user }, error: authError } = await callerClient.auth.getUser()
    if (authError || !user) return json({ error: "Sessão inválida." }, 401)
    const db = createClient(url, serviceKey, { auth: { persistSession: false } })
    const { data: profile, error: profileError } = await db.from("profiles").select("role,status").eq("id", user.id).maybeSingle()
    if (profileError) throw profileError
    if (profile?.role !== "admin" || !["approved", "active"].includes(profile.status)) return json({ error: "Acesso restrito a administradores ativos." }, 403)

    const body = await req.json()
    if (body.action === "create") {
      const sourceUrl = typeof body.source_url === "string" ? body.source_url.trim() : ""
      const id = videoId(sourceUrl)
      if (!id) return json({ error: "Informe um link válido de vídeo do YouTube." }, 400)
      const { data, error } = await db.from("ai_song_map_jobs").insert({
        source_url: sourceUrl, source_video_id: id, prompt_notes: typeof body.notes === "string" ? body.notes.slice(0, 2000) : null,
        created_by: user.id, updated_by: user.id, status: "queued", stage: "identifying",
        progress_detail: "Solicitação recebida. A integração de análise automática ainda será conectada."
      }).select("*").single()
      if (error) throw error
      await db.from("ai_song_map_events").insert({ job_id: data.id, actor_id: user.id, event_type: "created" })
      return json({ job: data })
    }
    const jobId = typeof body.job_id === "string" ? body.job_id : ""
    if (!jobId) return json({ error: "Análise não informada." }, 400)
    const { data: job, error: jobError } = await db.from("ai_song_map_jobs").select("*").eq("id", jobId).maybeSingle()
    if (jobError) throw jobError
    if (!job) return json({ error: "Análise não encontrada." }, 404)

    if (body.action === "save") {
      const sections = body.map_sections
      if (!Array.isArray(sections) || sections.length > 100) return json({ error: "Mapa inválido." }, 400)
      const clean: Section[] = sections.map((section: Section) => ({
        section_type: String(section.section_type || "").trim().slice(0, 80),
        section_number: Number.isFinite(Number(section.section_number)) ? Number(section.section_number) : 1,
        notes: typeof section.notes === "string" ? section.notes.slice(0, 1000) : null,
        confidence: ["high", "medium", "low"].includes(section.confidence || "") ? section.confidence : "medium",
      }))
      if (clean.some(section => !section.section_type)) return json({ error: "Toda seção precisa ter um nome." }, 400)
      const patch = {
        source_title: typeof body.source_title === "string" ? body.source_title.trim().slice(0, 200) : job.source_title,
        source_artist: typeof body.source_artist === "string" ? body.source_artist.trim().slice(0, 200) : job.source_artist,
        map_sections: clean, status: "manual_edit", stage: "review", updated_by: user.id, updated_at: new Date().toISOString(),
      }
      const { error } = await db.from("ai_song_map_jobs").update(patch).eq("id", jobId)
      if (error) throw error
      await db.from("ai_song_map_events").insert({ job_id: jobId, actor_id: user.id, event_type: "edited" })
      return json({ success: true })
    }
    if (body.action === "reject") {
      const { error } = await db.from("ai_song_map_jobs").update({
        status: "manual_edit", stage: "review", updated_by: user.id, updated_at: new Date().toISOString(),
        progress_detail: "Devolvida para edição manual."
      }).eq("id", jobId)
      if (error) throw error
      await db.from("ai_song_map_events").insert({ job_id: jobId, actor_id: user.id, event_type: "rejected_to_manual" })
      return json({ success: true })
    }
    if (body.action === "publish") {
      if (!Array.isArray(job.map_sections) || job.map_sections.length === 0) return json({ error: "Adicione ao menos uma seção antes de publicar." }, 400)
      const { data: song, error: songError } = await db.from("songs").insert({
        title: job.source_title || "Música sem título", artist: job.source_artist || "Artista não identificado",
        youtube_url: job.source_url, created_by: user.id,
      }).select("id").single()
      if (songError) throw songError
      const sections = (job.map_sections as Section[]).map((section, index) => ({
        song_id: song.id, section_type: section.section_type, section_number: section.section_number || 1,
        position: index, notes: section.notes || null,
      }))
      const { error: sectionError } = await db.from("song_sections").insert(sections)
      if (sectionError) {
        await db.from("songs").delete().eq("id", song.id)
        throw sectionError
      }
      const { error } = await db.from("ai_song_map_jobs").update({
        status: "published", stage: "published", updated_by: user.id, approved_by: user.id,
        approved_at: new Date().toISOString(), updated_at: new Date().toISOString(), prompt_notes: null,
      }).eq("id", jobId)
      if (error) throw error
      await db.from("ai_song_map_events").insert({ job_id: jobId, actor_id: user.id, event_type: "approved" })
      return json({ success: true, song_id: song.id })
    }
    return json({ error: "Ação não reconhecida." }, 400)
  } catch (error) {
    console.error("AI_STUDIO_ERROR", error)
    return json({ error: error instanceof Error ? error.message : "Erro interno." }, 500)
  }
})
