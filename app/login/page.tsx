"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabaseClient";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [pass, setPass] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function signIn() {
    setLoading(true);
    setMsg(null);
    const { error } = await supabase.auth.signInWithPassword({ email, password: pass });
    setLoading(false);
    if (error) return setMsg(error.message);
    router.push("/");
  }

  async function signUp() {
    setLoading(true);
    setMsg(null);
    const { error } = await supabase.auth.signUp({ email, password: pass });
    setLoading(false);
    if (error) return setMsg(error.message);
    setMsg("Conta criada. Se o Supabase pedir confirmação por e-mail, confirme e depois faça login.");
  }

  return (
    <div className="min-h-screen flex items-center justify-center p-6">
      <div className="w-full max-w-md rounded-2xl border p-6 shadow-sm">
        <h1 className="text-xl font-semibold">Redação MVP — Login</h1>
        <p className="text-sm opacity-70 mt-1">Entre com e-mail e senha.</p>

        <div className="mt-4 space-y-3">
          <input
            className="w-full rounded-xl border p-3"
            placeholder="email@escola.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
          <input
            className="w-full rounded-xl border p-3"
            placeholder="senha"
            type="password"
            value={pass}
            onChange={(e) => setPass(e.target.value)}
          />

          {msg && <div className="text-sm text-red-600">{msg}</div>}

          <div className="flex gap-2">
            <button
              onClick={signIn}
              disabled={loading}
              className="flex-1 rounded-xl bg-black text-white py-3 disabled:opacity-50"
            >
              Entrar
            </button>
            <button
              onClick={signUp}
              disabled={loading}
              className="flex-1 rounded-xl border py-3 disabled:opacity-50"
            >
              Criar conta
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
