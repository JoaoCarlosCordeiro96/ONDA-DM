import { createClient } from "https://esm.sh/@supabase/supabase-js@2"

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
}
type Section = { section_type: string; section_number: number; repeat_count?: number; notes?: string | null; confidence?: string }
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
async function geminiGenerate(contents: unknown[], apiKey: string, jsonMode = false): Promise<string> {
  const input = contents.map((part: any) => {
    if (part.text) return { type: "text", text: part.text }
    if (part.fileData?.fileUri) return { type: "audio", uri: part.fileData.fileUri, mime_type: part.fileData.mimeType }
    return part
  })
  const response = await fetch("https://generativelanguage.googleapis.com/v1beta/interactions", {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
    body: JSON.stringify({
      model: "gemini-3.5-flash-lite",
      input,
      store: false,
      ...(jsonMode ? { response_format: { type: "text", mime_type: "application/json" } } : {}),
    }),
  })
  const payload = await response.json()
  if (!response.ok) {
    if (response.status === 429) throw new Error("Limite gratuito do Gemini atingido. Aguarde a renovação ou consulte os limites do projeto no AI Studio.")
    if (response.status === 401 || response.status === 403) throw new Error("A chave GEMINI_API_KEY foi recusada. Confira a chave e o projeto no Google AI Studio.")
    throw new Error(payload?.error?.message || "Falha ao consultar o Gemini.")
  }
  const text = typeof payload?.output_text === "string" ? payload.output_text.trim() : Array.isArray(payload?.steps) ? payload.steps.filter((step: any) => step?.type === "model_output").flatMap((step: any) => Array.isArray(step.content) ? step.content : []).filter((part: any) => part?.type === "text").map((part: any) => part.text || "").join("").trim() : ""
  if (!text) {
    const status = payload?.status || "desconhecido"
    throw new Error("O Gemini não retornou texto. Status da interação: " + status + ".")
  }
  return text
}

async function makeMap(sourceText: string, apiKey: string, source: "audio" | "lyrics" | "video" | "video_lyrics", mediaContent?: { type: "audio" | "video"; uri: string; mime_type: string }, notes = "", learningExamples: unknown[] = []) {
  const prompt = `Você é um assistente especializado em análise estrutural de músicas para músicos. Use SOMENTE evidências do material fornecido. Quando houver áudio ou vídeo, OUÇA E ANALISE A TRILHA SONORA ORIGINAL diretamente: identifique mudanças de arranjo, introduções, interlúdios, solos, pausas, finais e repetições instrumentais, mesmo quando não houver voz. Não trate a transcrição como substituta do áudio. Use a letra apenas para reconhecer as partes vocais e confirmar repetições. Quando não houver áudio e a fonte for apenas letra/transcrição, não deduza seções instrumentais. Identifique seções na ordem cronológica, repetindo cada ocorrência (não agrupe refrões repetidos). Use nomes curtos em português como Introdução, Verso, Pré-refrão, Refrão, Ponte, Pós-refrão, Interlúdio, Solo e Final. Numere ocorrências repetidas por tipo. Não crie partes sem evidência; sinalize baixa confiança quando houver dúvida. Se não houver evidência suficiente, retorne sections vazio. Retorne APENAS JSON: { "title": string|null, "artist": string|null, "sections": [{ "section_type": string, "section_number": number, "repeat_count": number, "confidence": "high"|"medium"|"low", "notes": string }] }. Em repeat_count, informe quantas vezes a seção deve ser executada; use 1 quando não houver indicação explícita de repetição. Fonte: ${source}.${notes ? "\\nOrientações do administrador para esta análise: " + notes : ""}${learningExamples.length ? "\\nExemplos de correções anteriores aprovadas por administradores (use como referência de critérios, nunca copie estruturas sem evidência no material atual): " + JSON.stringify(learningExamples) : ""}`;
  const contents: any[] = [{ text: prompt }];
  if (sourceText.trim()) contents.push({ text: "LETRA / TRANSCRIÇÃO DE APOIO:\\n" + sourceText.slice(0, 45000) });
  if (mediaContent) contents.push(mediaContent);
  const raw = await geminiGenerate(contents, apiKey, true);
  let parsed: Record<string, unknown>;
  try { parsed = JSON.parse(raw) } catch { throw new Error("O Gemini retornou uma estrutura inválida. Tente novamente.") }
  const sections = Array.isArray(parsed.sections) ? parsed.sections.slice(0, 100).map((s: Section) => ({
    section_type: String(s.section_type || "").trim().slice(0, 80),
    section_number: Number.isFinite(Number(s.section_number)) ? Number(s.section_number) : 1,
    repeat_count: Math.max(1, Math.min(99, Number.isFinite(Number(s.repeat_count)) ? Math.floor(Number(s.repeat_count)) : 1)),
    confidence: ["high", "medium", "low"].includes(s.confidence || "") ? s.confidence : "low",
    notes: null,
  })).filter((s: Section) => s.section_type) : [];
  return { title: typeof parsed.title === "string" ? parsed.title.slice(0, 200) : null, artist: typeof parsed.artist === "string" ? parsed.artist.slice(0, 200) : null, sections };
}

async function uploadAudioForAnalysis(file: Blob, fileName: string, apiKey: string): Promise<{ mimeType: string; fileUri: string; googleFileName: string }> {
  const mimeType = file.type || "audio/mpeg";
  const bytes = new Uint8Array(await file.arrayBuffer());
  const start = await fetch("https://generativelanguage.googleapis.com/upload/v1beta/files?key=" + encodeURIComponent(apiKey), {
    method: "POST", headers: { "X-Goog-Upload-Protocol": "resumable", "X-Goog-Upload-Command": "start", "X-Goog-Upload-Header-Content-Length": String(bytes.byteLength), "X-Goog-Upload-Header-Content-Type": mimeType, "Content-Type": "application/json" },
    body: JSON.stringify({ file: { display_name: fileName.slice(0, 100) } }),
  });
  if (!start.ok) throw new Error((await start.text()) || "Não foi possível iniciar o envio do áudio ao Gemini.");
  const uploadUrl = start.headers.get("x-goog-upload-url");
  if (!uploadUrl) throw new Error("O Gemini não retornou o endereço de envio do áudio.");
  const uploaded = await fetch(uploadUrl, { method: "POST", headers: { "X-Goog-Upload-Offset": "0", "X-Goog-Upload-Command": "upload, finalize", "Content-Length": String(bytes.byteLength), "Content-Type": mimeType }, body: bytes });
  const payload = await uploaded.json();
  if (!uploaded.ok || !payload?.file?.uri) throw new Error(payload?.error?.message || "Falha ao enviar o áudio ao Gemini.");
  return { mimeType, fileUri: payload.file.uri, googleFileName: payload.file.name };
}

async function transcribeWithGemini(file: Blob, fileName: string, apiKey: string): Promise<string> {
  const mimeType = file.type || "audio/mpeg"
  const bytes = new Uint8Array(await file.arrayBuffer())
  const start = await fetch("https://generativelanguage.googleapis.com/upload/v1beta/files?key=" + encodeURIComponent(apiKey), {
    method: "POST", headers: { "X-Goog-Upload-Protocol": "resumable", "X-Goog-Upload-Command": "start", "X-Goog-Upload-Header-Content-Length": String(bytes.byteLength), "X-Goog-Upload-Header-Content-Type": mimeType, "Content-Type": "application/json" },
    body: JSON.stringify({ file: { display_name: fileName.slice(0, 100) } }),
  })
  if (!start.ok) throw new Error((await start.text()) || "Não foi possível iniciar o envio do áudio ao Gemini.")
  const uploadUrl = start.headers.get("x-goog-upload-url")
  if (!uploadUrl) throw new Error("O Gemini não retornou o endereço de envio do áudio.")
  const uploaded = await fetch(uploadUrl, { method: "POST", headers: { "X-Goog-Upload-Offset": "0", "X-Goog-Upload-Command": "upload, finalize", "Content-Length": String(bytes.byteLength), "Content-Type": mimeType }, body: bytes })
  const uploadedPayload = await uploaded.json()
  if (!uploaded.ok || !uploadedPayload?.file?.uri) throw new Error(uploadedPayload?.error?.message || "Falha ao enviar o áudio ao Gemini.")
  const fileUri = uploadedPayload.file.uri
  const googleFileName = uploadedPayload.file.name
  try {
    return await geminiGenerate([{ text: "Transcreva fielmente todo o conteúdo vocal audível deste áudio em português. Preserve a ordem das linhas e repetições. Não invente trechos inaudíveis. Retorne somente a transcrição, sem comentários." }, { fileData: { mimeType, fileUri } }], apiKey)
  } finally {
    if (googleFileName) await fetch("https://generativelanguage.googleapis.com/v1beta/" + googleFileName + "?key=" + encodeURIComponent(apiKey), { method: "DELETE" }).catch(() => undefined)
  }
}

async function getSupadataTranscript(videoUrl: string, apiKey: string): Promise<string> {
  async function requestTranscript(mode: "auto" | "generate") {
    const endpoint = new URL("https://api.supadata.ai/v1/transcript")
    endpoint.searchParams.set("url", videoUrl)
    endpoint.searchParams.set("lang", "pt")
    endpoint.searchParams.set("text", "true")
    endpoint.searchParams.set("mode", mode)
    return await fetch(endpoint.toString(), { headers: { "x-api-key": apiKey } })
  }
  let response = await requestTranscript("auto")
  let payload = await response.json()
  if (response.status === 206 || payload?.error === "transcript-unavailable") {
    response = await requestTranscript("generate")
    payload = await response.json()
  }
  if (response.status === 202 && typeof payload?.jobId === "string") {
    const jobId = payload.jobId
    for (let attempt = 0; attempt < 35; attempt++) {
      await new Promise(resolve => setTimeout(resolve, 2000))
      const poll = await fetch(`https://api.supadata.ai/v1/transcript/${encodeURIComponent(jobId)}`, {
        headers: { "x-api-key": apiKey },
      })
      payload = await poll.json()
      if (!poll.ok) throw new Error(payload?.details || payload?.message || "Não foi possível consultar a transcrição no Supadata.")
      if (payload.status === "completed") {
        payload = payload.result || payload
        response = poll
        break
      }
      if (payload.status === "failed") throw new Error(payload?.error?.details || payload?.error?.message || "A transcrição do YouTube falhou.")
    }
    if (payload?.status === "queued" || payload?.status === "active") {
      throw new Error("A transcrição ainda está sendo processada pelo Supadata. Aguarde um pouco e tente novamente.")
    }
  }
  if (!response.ok) {
    const message = payload?.details || payload?.message || payload?.error?.message
    if (response.status === 401) throw new Error("A chave Supadata foi recusada. Confira o segredo SUPADATA_API_KEY no Supabase.")
    if (response.status === 402) throw new Error("A conta Supadata está sem créditos disponíveis.")
    if (response.status === 429) throw new Error("Limite de solicitações Supadata atingido. Aguarde e tente novamente.")
    throw new Error(message || "Não foi possível obter a transcrição do YouTube.")
  }
  const transcript = typeof payload?.content === "string"
    ? payload.content
    : Array.isArray(payload?.content)
      ? payload.content.map((part: { text?: string; content?: string }) => part.text || part.content || "").join(" ")
      : ""
  if (transcript.trim().length < 30) throw new Error("O vídeo não forneceu uma transcrição suficiente. Tente colar a letra manualmente.")
  return transcript.trim().slice(0, 45000)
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
      const id = sourceUrl ? videoId(sourceUrl) : null
      const mode = body.input_mode === "audio" ? "audio" : body.input_mode === "lyrics" ? "lyrics" : "youtube"
      if (mode === "youtube" && !id) return json({ error: "Informe um link válido de vídeo do YouTube." }, 400)
      const { data, error } = await db.from("ai_song_map_jobs").insert({
        source_url: sourceUrl || `manual://${mode}`, source_video_id: id || `manual-${mode}`,
        input_mode: mode, prompt_notes: typeof body.notes === "string" ? body.notes.slice(0, 2000) : null,
        created_by: user.id, updated_by: user.id, status: "queued", stage: "identifying",
        progress_detail: "Solicitação recebida. Aguardando material para análise."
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

    if (body.action === "analyze_audio" || body.action === "analyze_text" || body.action === "analyze_youtube") {
      const apiKey = Deno.env.get("GEMINI_API_KEY")
      if (!apiKey) return json({ error: "A chave GEMINI_API_KEY não está configurada nos Secrets do Supabase." }, 500)
      let sourceText = ""
      let sourceKind: "audio" | "lyrics" | "video" | "video_lyrics" = "lyrics"
      let audioFileData: { mimeType: string; fileUri: string; googleFileName: string } | null = null
      let videoContent: { type: "video"; uri: string; mime_type: string } | null = null
      if (body.action === "analyze_youtube") {
        const suppliedLyrics = typeof body.transcript === "string" ? body.transcript.trim() : ""
        if (suppliedLyrics.length > 45000) return json({ error: "A letra ultrapassa o limite de 45 mil caracteres." }, 413)
        const supadataKey = Deno.env.get("SUPADATA_API_KEY")
        if (!job.source_url || !videoId(job.source_url)) return json({ error: "O link do YouTube desta análise é inválido." }, 400)
        await db.from("ai_song_map_jobs").update({ status: "processing", stage: "acquiring_source", progress_detail: "Obtendo transcrição do YouTube...", updated_by: user.id }).eq("id", jobId)
        videoContent = { type: "video", uri: job.source_url, mime_type: "video/mp4" }
        let videoTranscript = ""
        if (supadataKey) {
          try { videoTranscript = await getSupadataTranscript(job.source_url, supadataKey) }
          catch (error) {
            if (!suppliedLyrics && !videoContent) throw error
          }
        }
        if (suppliedLyrics && videoTranscript) {
          sourceText = "LETRA FORNECIDA PELO USUÁRIO (FONTE PRINCIPAL):\n" + suppliedLyrics + "\n\nTRANSCRIÇÃO AUTOMÁTICA DO VÍDEO (FONTE COMPLEMENTAR):\n" + videoTranscript
          sourceKind = "video_lyrics"
        } else if (suppliedLyrics) {
          sourceText = "LETRA FORNECIDA PELO USUÁRIO (ÚNICA FONTE DISPONÍVEL):\n" + suppliedLyrics
          sourceKind = "video_lyrics"
        } else {
          sourceText = videoTranscript
          sourceKind = "video"
        }
      } else if (body.action === "analyze_audio") {
        const audioPath = typeof body.audio_path === "string" ? body.audio_path : ""
        if (!audioPath || !audioPath.startsWith(`${jobId}/`)) return json({ error: "Arquivo de áudio inválido para esta análise." }, 400)
        const { data: file, error: downloadError } = await db.storage.from("ai-song-audio").download(audioPath)
        if (downloadError || !file) throw new Error("Não foi possível acessar o áudio enviado.")
        if (file.size > 25 * 1024 * 1024) return json({ error: "O arquivo ultrapassa o limite de 25 MB." }, 413)
        const suppliedLyrics = typeof body.transcript === "string" ? body.transcript.trim() : ""
        if (suppliedLyrics.length > 45000) return json({ error: "A letra ultrapassa o limite de 45 mil caracteres." }, 413)
        await db.from("ai_song_map_jobs").update({ status: "processing", stage: "analyzing", progress_detail: "Enviando áudio para análise musical multimodal pelo Gemini...", audio_path: audioPath, updated_by: user.id }).eq("id", jobId)
        audioFileData = await uploadAudioForAnalysis(file, audioPath.split("/").pop() || "audio-upload", apiKey)
        sourceText = suppliedLyrics
        sourceKind = "audio"
      } else {
        sourceText = typeof body.transcript === "string" ? body.transcript.trim() : ""
        if (sourceText.length < 30) return json({ error: "Cole uma letra ou transcrição com pelo menos 30 caracteres." }, 400)
        if (sourceText.length > 45000) return json({ error: "O texto ultrapassa o limite de 45 mil caracteres." }, 413)
        await db.from("ai_song_map_jobs").update({ status: "processing", stage: "analyzing", progress_detail: "Analisando a letra/transcrição...", updated_by: user.id }).eq("id", jobId)
      }
      if (!sourceText.trim() && !audioFileData && !videoContent) throw new Error("Não foi possível obter material utilizável para a análise.")
      const { data: approvedLearning } = await db.from("ai_song_map_jobs")
        .select("source_title,source_artist,analysis_source,original_map_sections,map_sections")
        .eq("learning_status", "approved").not("original_map_sections", "is", null)
        .order("updated_at", { ascending: false }).limit(5)
      let result
      try {
        result = await makeMap(sourceText, apiKey, sourceKind, audioFileData ? { type: "audio", uri: audioFileData.fileUri, mime_type: audioFileData.mimeType } : videoContent || undefined, typeof job.prompt_notes === "string" ? job.prompt_notes : "", approvedLearning || [])
      } finally {
        if (audioFileData?.googleFileName) await fetch("https://generativelanguage.googleapis.com/v1beta/" + audioFileData.googleFileName + "?key=" + encodeURIComponent(apiKey), { method: "DELETE" }).catch(() => undefined)
        if (body.action === "analyze_audio" && typeof body.audio_path === "string") await db.storage.from("ai-song-audio").remove([body.audio_path])
      }
      const { error: updateError } = await db.from("ai_song_map_jobs").update({
        source_title: result.title || job.source_title, source_artist: result.artist || job.source_artist,
        map_sections: result.sections, analysis_source: sourceKind,
        status: "awaiting_review", stage: "review", progress_detail: "Análise concluída. Revise cada seção antes de publicar.",
        error_message: null, prompt_notes: null, source_transcript: null, updated_by: user.id,
        updated_at: new Date().toISOString(), completed_at: new Date().toISOString(),
      }).eq("id", jobId)
      if (updateError) throw updateError
      await db.from("ai_song_map_events").insert({ job_id: jobId, actor_id: user.id, event_type: "analysis_retried" })
      return json({ success: true, sections_count: result.sections.length })
    }

    if (body.action === "save") {
      const sections = body.map_sections
      if (!Array.isArray(sections) || sections.length > 100) return json({ error: "Mapa inválido." }, 400)
      const clean: Section[] = sections.map((section: Section) => ({
        section_type: String(section.section_type || "").trim().slice(0, 80),
        section_number: Number.isFinite(Number(section.section_number)) ? Number(section.section_number) : 1,
        repeat_count: Math.max(1, Math.min(99, Math.floor(Number(section.repeat_count) || 1))),
        notes: null,
        confidence: ["high", "medium", "low"].includes(section.confidence || "") ? section.confidence : "medium",
      }))
      if (clean.some(section => !section.section_type)) return json({ error: "Toda seção precisa ter um nome." }, 400)
      const patch = {
        source_title: typeof body.source_title === "string" ? body.source_title.trim().slice(0, 200) : job.source_title,
        source_artist: typeof body.source_artist === "string" ? body.source_artist.trim().slice(0, 200) : job.source_artist,
        original_map_sections: job.original_map_sections || job.map_sections,
        learning_status: JSON.stringify(job.map_sections || []) === JSON.stringify(clean) ? (job.learning_status || "none") : "pending",
        map_sections: clean, status: "manual_edit", stage: "review", updated_by: user.id, updated_at: new Date().toISOString(),
      }
      const { error } = await db.from("ai_song_map_jobs").update(patch).eq("id", jobId)
      if (error) throw error
      await db.from("ai_song_map_events").insert({ job_id: jobId, actor_id: user.id, event_type: "edited" })
      return json({ success: true })
    }
    if (body.action === "approve_learning") {
      if (!Array.isArray(job.original_map_sections) || job.original_map_sections.length === 0) return json({ error: "Esta análise não possui um mapa original para comparar." }, 400)
      if (!Array.isArray(job.map_sections) || job.map_sections.length === 0) return json({ error: "Salve uma correção antes de aprová-la como aprendizado." }, 400)
      const { error } = await db.from("ai_song_map_jobs").update({ learning_status: "approved", updated_by: user.id, updated_at: new Date().toISOString() }).eq("id", jobId)
      if (error) throw error
      return json({ success: true, learning_status: "approved" })
    }
    if (body.action === "reject") {
      const { error } = await db.from("ai_song_map_jobs").delete().eq("id", jobId)
      if (error) throw error
      return json({ success: true, status: "rejected" })
    }
    if (body.action === "publish") {
      if (job.status === "published") return json({ success: true, already_published: true })
      const rawSections = Array.isArray(body.map_sections) ? body.map_sections : job.map_sections
      if (!Array.isArray(rawSections) || rawSections.length === 0 || rawSections.length > 100) return json({ error: "Adicione ao menos uma seção antes de publicar." }, 400)
      const cleanSections = (rawSections as Section[]).map(section => ({
        section_type: String(section.section_type || "").trim().slice(0, 80),
        section_number: Number.isFinite(Number(section.section_number)) ? Number(section.section_number) : 1,
        repeat_count: Math.max(1, Math.min(99, Math.floor(Number(section.repeat_count) || 1))),
      }))
      if (cleanSections.some(section => !section.section_type)) return json({ error: "Toda seção precisa ter um nome." }, 400)
      const finalTitle = typeof body.source_title === "string" ? body.source_title.trim().slice(0, 200) : job.source_title
      const finalArtist = typeof body.source_artist === "string" ? body.source_artist.trim().slice(0, 200) : job.source_artist
      if (!finalTitle?.trim() || !finalArtist?.trim()) return json({ error: "Informe o título e o artista antes de publicar." }, 400)
      const { data: song, error: songError } = await db.from("songs").insert({
        title: finalTitle,
        artist: finalArtist,
        reference_version: null,
        youtube_url: job.source_url.startsWith("http") ? job.source_url : null,
        original_key: null,
        original_bpm: null,
        created_by: user.id,
        updated_at: new Date().toISOString(),
      }).select("id").single()
      if (songError) throw songError
      const sections = cleanSections.map((section, index) => ({
        song_id: song.id, section_type: section.section_type, section_number: section.section_number || 1,
        repeat_count: section.repeat_count || 1, position: index, notes: null,
      }))
      const { error: sectionError } = await db.from("song_sections").insert(sections)
      if (sectionError) {
        await db.from("songs").delete().eq("id", song.id)
        throw sectionError
      }
      const { data: publishedJob, error: publishError } = await db.from("ai_song_map_jobs").update({
        source_title: finalTitle, source_artist: finalArtist, map_sections: cleanSections.map(section => ({ ...section, confidence: "medium", notes: null })),
        status: "published", stage: "published", progress_detail: "Mapa publicado na biblioteca compartilhada.",
        updated_by: user.id, approved_by: user.id, approved_at: new Date().toISOString(),
        updated_at: new Date().toISOString(), completed_at: new Date().toISOString(), prompt_notes: null,
      }).eq("id", jobId).select("id,status").single()
      if (publishError || !publishedJob || publishedJob.status !== "published") {
        await db.from("song_sections").delete().eq("song_id", song.id)
        await db.from("songs").delete().eq("id", song.id)
        throw publishError || new Error("A música foi criada, mas não foi possível finalizar a análise.")
      }
      await db.from("ai_song_map_events").insert({ job_id: jobId, actor_id: user.id, event_type: "approved" })
      return json({ success: true, song_id: song.id, status: publishedJob.status })
    }
    return json({ error: "Ação não reconhecida." }, 400)
  } catch (error) {
    console.error("AI_STUDIO_ERROR", error)
    const detail = error && typeof error === "object"
      ? error as { message?: unknown; details?: unknown; hint?: unknown; code?: unknown }
      : null
    const message = error instanceof Error
      ? error.message
      : typeof detail?.message === "string" && detail.message.trim()
        ? detail.message
        : typeof error === "string" && error.trim()
          ? error
          : "Falha inesperada no servidor."
    const diagnostics = [
      typeof detail?.code === "string" ? "Código: " + detail.code : "",
      typeof detail?.details === "string" ? "Detalhes: " + detail.details : "",
      typeof detail?.hint === "string" ? "Orientação: " + detail.hint : "",
    ].filter(Boolean).join(" | ")
    return json({ error: diagnostics ? message + " — " + diagnostics : message }, 500)
  }
})
