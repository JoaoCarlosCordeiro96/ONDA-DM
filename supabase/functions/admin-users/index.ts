import { createClient } from "https://esm.sh/@supabase/supabase-js@2"

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders })
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
    status, headers: { ...corsHeaders, "Content-Type": "application/json" },
  })
  try {
    const authorization = req.headers.get("Authorization")
    if (!authorization) return json({ error: "Não autenticado." }, 401)
    const url = Deno.env.get("SUPABASE_URL")!
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
    const callerClient = createClient(url, anonKey, { global: { headers: { Authorization: authorization } } })
    const { data: { user: caller }, error: authError } = await callerClient.auth.getUser()
    if (authError || !caller) return json({ error: "Sessão inválida." }, 401)
    const admin = createClient(url, serviceKey, { auth: { persistSession: false } })
    const { data: callerProfile, error: profileError } = await admin.from("profiles").select("role,status").eq("id", caller.id).maybeSingle()
    if (profileError) {
      console.error("ADMIN_PROFILE_QUERY_ERROR", profileError.message)
      return json({ error: "Falha ao consultar perfil: " + profileError.message }, 500)
    }
    if (!callerProfile) {
      console.error("ADMIN_PROFILE_NOT_FOUND", caller.id)
      return json({ error: "Perfil não encontrado para o usuário autenticado." }, 403)
    }
    if (callerProfile.role !== "admin" || !["approved", "active"].includes(callerProfile.status)) {
      console.error("ADMIN_PROFILE_FORBIDDEN", JSON.stringify({ role: callerProfile.role, status: callerProfile.status }))
      return json({ error: "Acesso restrito. Perfil encontrado com role=" + callerProfile.role + " e status=" + callerProfile.status }, 403)
    }
    const body = await req.json()
    if (body.action === "list") {
      const { data, error } = await admin.from("profiles").select("id,email,role,status").order("email")
      if (error) throw error
      return json({ users: data || [] })
    }
    const userId = typeof body.userId === "string" ? body.userId : ""
    if (!userId) return json({ error: "Usuário não informado." }, 400)
    if (userId === caller.id) return json({ error: "Você não pode alterar ou excluir sua própria conta por aqui." }, 400)
    if (body.action === "update") {
      const patch = body.patch
      if (!patch || typeof patch !== "object" || Array.isArray(patch)) return json({ error: "Alteração inválida." }, 400)
      const allowed: Record<string, string[]> = { status: ["approved", "active", "pending", "blocked"], role: ["admin", "user"] }
      const safe: Record<string, string> = {}
      for (const [key, value] of Object.entries(patch)) {
        if (!allowed[key] || typeof value !== "string" || !allowed[key].includes(value)) return json({ error: "Permissão ou status inválido." }, 400)
        safe[key] = value
      }
      if (Object.keys(safe).length !== 1) return json({ error: "Envie uma alteração por vez." }, 400)
      const { data: target, error: targetError } = await admin.from("profiles").select("role").eq("id", userId).maybeSingle()
      if (targetError || !target) return json({ error: "Usuário não encontrado." }, 404)
      if (target.role === "admin" && (safe.role === "user" || safe.status === "blocked")) {
        const { count, error } = await admin.from("profiles").select("id", { count: "exact", head: true }).eq("role", "admin").in("status", ["approved", "active"])
        if (error) throw error
        if ((count || 0) <= 1) return json({ error: "Não é possível remover ou bloquear o último administrador ativo." }, 409)
      }
      const { error } = await admin.from("profiles").update(safe).eq("id", userId)
      if (error) throw error
      return json({ success: true })
    }
    if (body.action === "delete") {
      const { data: target, error: targetError } = await admin.from("profiles").select("role").eq("id", userId).maybeSingle()
      if (targetError || !target) return json({ error: "Usuário não encontrado." }, 404)
      if (target.role === "admin") {
        const { count, error } = await admin.from("profiles").select("id", { count: "exact", head: true }).eq("role", "admin").in("status", ["approved", "active"])
        if (error) throw error
        if ((count || 0) <= 1) return json({ error: "Não é possível excluir o último administrador ativo." }, 409)
      }
      const { error } = await admin.auth.admin.deleteUser(userId)
      if (error) throw error
      return json({ success: true })
    }
    return json({ error: "Ação não reconhecida." }, 400)
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : "Erro interno." }, 500)
  }
})
