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
const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))

function isTemporaryGeminiOverload(status: number, message: string): boolean {
  const normalized = message.toLowerCase()
  const overload = /high demand|overload|temporar|try again later|too many requests|rate.?limit|resource exhausted/.test(normalized)
  return status === 500 || status === 502 || status === 503 || status === 504 || ((status === 429) && overload)
}

async function geminiGenerate(contents: unknown[], apiKey: string, jsonMode = false): Promise<string> {
  const input = contents.map((part: any) => {
    if (part.text) return { type: "text", text: part.text }
    if (part.fileData?.fileUri) {
      const mimeType = String(part.fileData.mimeType || "").toLowerCase()
      const mediaType = mimeType.startsWith("audio/") ? "audio"
        : mimeType.startsWith("video/") ? "video"
        : mimeType.startsWith("image/") ? "image"
        : "document"
      return { type: mediaType, uri: part.fileData.fileUri, mime_type: mimeType }
    }
    return part
  })

  const models = ["gemini-3.5-flash-lite", "gemini-3.8-flash"]
  let lastOverloadMessage = ""
  for (let modelIndex = 0; modelIndex < models.length; modelIndex++) {
    const model = models[modelIndex]
    const attempts = 2
    for (let attempt = 0; attempt < attempts; attempt++) {
      let response: Response
      let payload: any
      try {
        response = await fetch("https://generativelanguage.googleapis.com/v1beta/interactions", {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
          body: JSON.stringify({
            model,
            input,
            store: false,
            ...(jsonMode ? { response_format: { type: "text", mime_type: "application/json" } } : {}),
          }),
        })
        payload = await response.json().catch(() => ({}))
      } catch (error) {
        lastOverloadMessage = error instanceof Error ? error.message : "Falha de conexão com o Gemini."
        if (attempt + 1 < attempts) {
          await wait(attempt === 0 ? 900 : 1800)
          continue
        }
        break
      }

      if (response.ok) {
        const text = typeof payload?.output_text === "string" ? payload.output_text.trim() : Array.isArray(payload?.steps) ? payload.steps.filter((step: any) => step?.type === "model_output").flatMap((step: any) => Array.isArray(step.content) ? step.content : []).filter((part: any) => part?.type === "text").map((part: any) => part.text || "").join("").trim() : ""
        if (!text) {
          const status = payload?.status || "desconhecido"
          throw new Error("O Gemini não retornou texto. Status da interação: " + status + ".")
        }
        return text
      }

      const message = String(payload?.error?.message || "Falha ao consultar o Gemini.")
      if (response.status === 401 || response.status === 403) {
        throw new Error("A chave GEMINI_API_KEY foi recusada. Confira a chave e o projeto no Google AI Studio.")
      }
      if (response.status === 429 && !isTemporaryGeminiOverload(response.status, message)) {
        throw new Error("Limite de uso do Gemini atingido. Aguarde a renovação da cota ou consulte os limites do projeto no AI Studio. Detalhe: " + message)
      }
      if (!isTemporaryGeminiOverload(response.status, message)) throw new Error(message)

      lastOverloadMessage = message
      if (attempt + 1 < attempts) await wait(attempt === 0 ? 900 : 1800)
    }
    // Only switch models after both attempts on the current model fail from a temporary overload.
  }

  throw new Error("O Gemini está temporariamente sobrecarregado nos modelos principal e alternativo. O ONDA DM tentou novamente automaticamente, mantendo o vídeo do YouTube como entrada de análise. Aguarde alguns minutos e tente outra vez. Detalhe: " + lastOverloadMessage)
}

async function getYoutubeMetadata(videoUrl: string) {
  const response = await fetch("https://www.youtube.com/oembed?url=" + encodeURIComponent(videoUrl) + "&format=json")
  if (!response.ok) throw new Error("Não foi possível identificar o vídeo do YouTube.")
  const data = await response.json()
  let description = ""
  try {
    const page = await fetch(videoUrl, { headers: { "User-Agent": "Mozilla/5.0 (compatible; ONDA-DM/1.0)" } })
    if (page.ok) {
      const html = await page.text()
      const match = html.match(/<meta[^>]+(?:name|property)=["'](?:description|og:description)["'][^>]+content=["']([^"']*)["']/i)
      if (match?.[1]) description = match[1].replace(/&amp;/g, "&").replace(/&quot;/g, "\"").slice(0, 10000)
    }
  } catch { /* descrição é opcional */ }
  return { title: String(data.title || ""), artist: String(data.author_name || ""), description, url: videoUrl }
}
async function searchCifraClub(title: string, artist: string): Promise<string> {
  const query = [title, artist].filter(Boolean).join(" ").trim()
  if (!query) return ""
  try {
    const response = await fetch("https://www.cifraclub.com.br/search/?q=" + encodeURIComponent(query), { headers: { "User-Agent": "Mozilla/5.0 (compatible; ONDA-DM/1.0)" } })
    if (!response.ok) return ""
    const html = await response.text()
    const links = [...html.matchAll(/href="([^"]+)"/g)]
      .map(m => m[1].startsWith("http") ? m[1] : "https://www.cifraclub.com.br" + m[1])
      .filter(url => url.startsWith("https://www.cifraclub.com.br/"))
      .filter(url => !url.includes("/search/") && !url.includes("/explorar/"))
    const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim()
    const titleWords = norm(title).split(" ").filter(w => w.length > 2)
    const artistWords = norm(artist).split(" ").filter(w => w.length > 2)
    for (const candidate of [...new Set(links)].slice(0, 10)) {
      const slug = new URL(candidate).pathname.toLowerCase().replace(/[-/]/g, " ")
      const titleScore = titleWords.length ? titleWords.filter(w => slug.includes(w)).length / titleWords.length : 0
      const artistScore = artistWords.length ? artistWords.filter(w => slug.includes(w)).length / artistWords.length : 1
      if (titleScore < 0.6 || artistScore < 0.35) continue
      const song = await fetch(candidate, { headers: { "User-Agent": "Mozilla/5.0 (compatible; ONDA-DM/1.0)" } })
      if (!song.ok) continue
      const songHtml = await song.text()
      const headings = [...songHtml.matchAll(/<(?:h[1-6]|strong|b)[^>]*>([\s\S]{1,100}?)<\/(?:h[1-6]|strong|b)>/gi)]
        .map(m => m[1].replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim())
        .filter(s => /intro|introdução|verso|refrão|pré.?refrão|ponte|interlúdio|solo|final|instrumental/i.test(s))
      if (headings.length) return "FONTE COMPLEMENTAR CIFRA CLUB: " + candidate + "\nSeções/cabeçalhos encontrados: " + [...new Set(headings)].slice(0, 40).join(" | ")
    }
  } catch { /* fonte indisponível; continua sem cifra */ }
  return ""
}
function normalizeWords(value: string): string[] {
  return value.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9 ]/g, " ").split(/\s+/).filter(word => word.length > 2)
}

async function getLearningExamples(db: any, title: string, artist: string): Promise<string> {
  try {
    const { data, error } = await db.from("ai_song_map_examples")
      .select("source_title,source_artist,approved_sections")
      .order("approved_at", { ascending: false }).limit(60)
    if (error || !Array.isArray(data) || !data.length) return ""

    const targetTitle = new Set(normalizeWords(title))
    const targetArtist = new Set(normalizeWords(artist))
    const similarity = (target: Set<string>, candidate: Set<string>) =>
      target.size ? [...target].filter(word => candidate.has(word)).length / target.size : 0

    const ranked = data.map((example: any) => {
      const exampleTitle = new Set(normalizeWords(String(example.source_title || "")))
      const exampleArtist = new Set(normalizeWords(String(example.source_artist || "")))
      const titleScore = similarity(targetTitle, exampleTitle)
      const artistScore = similarity(targetArtist, exampleArtist)
      return { example, score: Math.max(titleScore, artistScore) }
    }).filter((item: any) => item.score >= 0.5)
      .sort((a: any, b: any) => b.score - a.score).slice(0, 3)

    if (!ranked.length) return ""
    console.log("AI_LEARNING_EXAMPLES_SELECTED", ranked.map(({ example }: any) => ({
      title: example.source_title, artist: example.source_artist,
    })))
    return "EXEMPLOS DE MAPAS REVISADOS E PUBLICADOS POR ADMINISTRADORES (referência de padrão estrutural; não copiar se a gravação atual divergir):\n" +
      ranked.map(({ example }: any) => JSON.stringify({
        title: example.source_title, artist: example.source_artist, approved_sections: example.approved_sections,
      })).join("\n")
  } catch (error) {
    console.error("AI_LEARNING_EXAMPLES_ERROR", error)
    return ""
  }
}

async function makeMap(sourceText: string, apiKey: string, source: "audio" | "lyrics" | "video" | "video_lyrics", youtubeVideoUrl = "") {
  const prompt = `Você é o organizador de mapas musicais do ONDA DM. A referência obrigatória é a gravação específica do YouTube enviada pelo usuário. Use título, artista e descrição extraídos desse vídeo para localizar materiais complementares. Cifras e letras de outros sites são apenas apoio: não presuma que outra versão tenha a mesma estrutura da gravação enviada. Organize somente seções sustentadas pelas evidências fornecidas, na ordem cronológica, registrando cada ocorrência separadamente. Identifique Introdução, Verso, Pré-refrão, Refrão, Pós-refrão, Ponte, Interlúdio, Solo, Instrumental e Final quando existirem. Identifique partes instrumentais apenas com evidência clara. Não invente seções, repetições ou detalhes. Não retorne acordes, tonalidade, BPM, notas, timestamps nem letras. Em notes, explique brevemente a evidência e sua origem (YouTube, cifra, letra ou inferência). Se fontes divergirem, priorize a referência do YouTube e reduza a confiança. Se não houver evidência suficiente, retorne sections vazio. Retorne APENAS JSON: { "title": string|null, "artist": string|null, "sections": [{ "section_type": string, "section_number": number, "repeat_count": number, "confidence": "high"|"medium"|"low", "notes": string }] }. Fonte: ${source}.`
  const contents: any[] = [{ text: prompt }]
  if (sourceText.trim()) contents.push({ text: sourceText.slice(0, 45000) })
  const raw = await geminiGenerate(contents, apiKey, true)
  let parsed: Record<string, unknown>
  try { parsed = JSON.parse(raw) } catch { throw new Error("O Gemini retornou uma estrutura inválida. Tente novamente.") }
  const sections = Array.isArray(parsed.sections) ? parsed.sections.slice(0, 100).map((s: Section) => ({
    section_type: String(s.section_type || "").trim().slice(0, 80),
    section_number: Number.isFinite(Number(s.section_number)) ? Number(s.section_number) : 1,
    repeat_count: Math.max(1, Math.min(99, Number.isFinite(Number(s.repeat_count)) ? Math.floor(Number(s.repeat_count)) : 1)),
    confidence: ["high", "medium", "low"].includes(s.confidence || "") ? s.confidence : "low",
    notes: typeof s.notes === "string" ? s.notes.slice(0, 500) : null,
  })).filter((s: Section) => s.section_type) : []
  return { title: typeof parsed.title === "string" ? parsed.title.slice(0, 200) : null, artist: typeof parsed.artist === "string" ? parsed.artist.slice(0, 200) : null, sections }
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
      let referenceTitle = job.source_title || ""
      let referenceArtist = job.source_artist || ""
      let sourceKind: "audio" | "lyrics" | "video" = "lyrics"
      if (body.action === "analyze_youtube") {
        const suppliedLyrics = typeof body.transcript === "string" ? body.transcript.trim() : ""
        if (suppliedLyrics.length > 45000) return json({ error: "A letra ultrapassa o limite de 45 mil caracteres." }, 413)
        const supadataKey = Deno.env.get("SUPADATA_API_KEY")
        if (!job.source_url || !videoId(job.source_url)) return json({ error: "O link do YouTube desta análise é inválido." }, 400)
        await db.from("ai_song_map_jobs").update({ status: "processing", stage: "acquiring_source", progress_detail: "Obtendo transcrição do YouTube...", updated_by: user.id }).eq("id", jobId)
        const metadata = await getYoutubeMetadata(job.source_url)
        referenceTitle = metadata.title
        referenceArtist = metadata.artist
        let videoTranscript = ""
        if (supadataKey) {
          try { videoTranscript = await getSupadataTranscript(job.source_url, supadataKey) }
          catch { videoTranscript = "" }
        }
        const cifra = await searchCifraClub(metadata.title, metadata.artist)
        sourceText = [
          "REFERÊNCIA OBRIGATÓRIA — VÍDEO DO YOUTUBE: " + metadata.url,
          "TÍTULO EXTRAÍDO DO YOUTUBE: " + metadata.title,
          "ARTISTA/CANAL DO YOUTUBE: " + metadata.artist,
          "DESCRIÇÃO DO VÍDEO: " + (metadata.description || "não disponível"),
          suppliedLyrics ? "LETRA FORNECIDA PELO USUÁRIO (APOIO):\\n" + suppliedLyrics : "",
          videoTranscript ? "TRANSCRIÇÃO AUTOMÁTICA (APOIO):\\n" + videoTranscript : "",
          cifra,
        ].filter(Boolean).join("\\n\\n").slice(0, 45000)
        sourceKind = "video_lyrics"
      } else if (body.action === "analyze_audio") {
        const audioPath = typeof body.audio_path === "string" ? body.audio_path : ""
        if (!audioPath || !audioPath.startsWith(`${jobId}/`)) return json({ error: "Arquivo de áudio inválido para esta análise." }, 400)
        const { data: file, error: downloadError } = await db.storage.from("ai-song-audio").download(audioPath)
        if (downloadError || !file) throw new Error("Não foi possível acessar o áudio enviado.")
        if (file.size > 25 * 1024 * 1024) return json({ error: "O arquivo ultrapassa o limite de 25 MB." }, 413)
        await db.from("ai_song_map_jobs").update({ status: "processing", stage: "analyzing", progress_detail: "Transcrevendo o áudio com Gemini...", audio_path: audioPath, updated_by: user.id }).eq("id", jobId)
        sourceText = await transcribeWithGemini(file, audioPath.split("/").pop() || "audio-upload", apiKey)
        sourceKind = "audio"
        await db.storage.from("ai-song-audio").remove([audioPath])
      } else {
        sourceText = typeof body.transcript === "string" ? body.transcript.trim() : ""
        if (sourceText.length < 30) return json({ error: "Cole uma letra ou transcrição com pelo menos 30 caracteres." }, 400)
        if (sourceText.length > 45000) return json({ error: "O texto ultrapassa o limite de 45 mil caracteres." }, 413)
        await db.from("ai_song_map_jobs").update({ status: "processing", stage: "analyzing", progress_detail: "Analisando a letra/transcrição...", updated_by: user.id }).eq("id", jobId)
      }
      if (!sourceText.trim() && sourceKind !== "video" && sourceKind !== "video_lyrics") throw new Error("Não foi possível obter uma transcrição utilizável.")
      const learningExamples = await getLearningExamples(db, referenceTitle, referenceArtist)
      if (learningExamples) sourceText += "\n\n" + learningExamples
      const result = await makeMap(sourceText, apiKey, sourceKind, job.input_mode === "youtube" ? job.source_url : "")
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
        original_map_sections: job.original_map_sections || job.map_sections,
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
      const { error: learningError } = await db.from("ai_song_map_examples").upsert({
        job_id: jobId, source_url: job.source_url, source_title: finalTitle, source_artist: finalArtist,
        original_sections: job.original_map_sections || job.map_sections || [],
        approved_sections: cleanSections, approved_by: user.id, approved_at: new Date().toISOString(),
      }, { onConflict: "job_id" })
      if (learningError) console.error("AI_LEARNING_EXAMPLE_SAVE_ERROR", learningError)
      return json({ success: true, song_id: song.id, status: publishedJob.status, learning_example_saved: !learningError })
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
