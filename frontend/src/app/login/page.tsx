"use client";

import { useState } from "react";
import { supabase } from "@/lib/supabase";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";

export default function LoginPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();

  const getFriendlyErrorMessage = (errorMsg: string) => {
    if (errorMsg.includes("Invalid login credentials")) {
      return "Hatalı e-posta veya şifre. Hesabınız yoksa önce 'Kayıt Ol' butonuna tıklayın.";
    }
    if (errorMsg.includes("email rate limit exceeded")) {
      return "Çok fazla kayıt isteği gönderildi (Supabase Saatlik Limit). Lütfen daha sonra tekrar deneyin veya yönetici ile iletişime geçin.";
    }
    if (errorMsg.includes("User already registered")) {
      return "Bu e-posta adresi zaten kayıtlı. Lütfen giriş yapmayı deneyin.";
    }
    return errorMsg;
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    const { error } = await supabase.auth.signInWithPassword({
      email,
      password,
    });
    if (error) {
      setError(getFriendlyErrorMessage(error.message));
    } else {
      router.push("/");
    }
    setLoading(false);
  };

  const handleSignUp = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    const { error } = await supabase.auth.signUp({
      email,
      password,
    });
    if (error) {
      setError(getFriendlyErrorMessage(error.message));
    } else {
      setError("Kayıt başarılı! Lütfen giriş yapın.");
    }
    setLoading(false);
  };

  return (
    <div className="flex h-screen items-center justify-center bg-gray-950 text-white">
      <div className="w-full max-w-md p-8 bg-gray-900 rounded-lg shadow-lg border border-gray-800">
        <h1 className="text-3xl font-bold mb-6 text-center text-blue-400">Lumina Cloud</h1>
        <p className="text-center text-gray-400 mb-6">Lütfen devam etmek için giriş yapın veya kayıt olun.</p>
        
        {error && (
          <div className="mb-4 p-3 bg-red-900/50 border border-red-500 text-red-200 rounded text-sm">
            {error}
          </div>
        )}

        <form className="space-y-4">
          <div>
            <label className="block text-sm font-medium mb-1 text-gray-300">E-Posta</label>
            <input
              type="email"
              className="w-full p-2 bg-gray-800 border border-gray-700 rounded text-white focus:outline-none focus:border-blue-500"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </div>
          <div>
            <label className="block text-sm font-medium mb-1 text-gray-300">Şifre</label>
            <input
              type="password"
              className="w-full p-2 bg-gray-800 border border-gray-700 rounded text-white focus:outline-none focus:border-blue-500"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
          </div>
          
          <div className="flex space-x-3 pt-4">
            <Button onClick={handleLogin} disabled={loading} className="w-full bg-blue-600 hover:bg-blue-700 text-white font-bold py-2 px-4 rounded">
              {loading ? "Bekleyin..." : "Giriş Yap"}
            </Button>
            <Button onClick={handleSignUp} disabled={loading} className="w-full bg-gray-700 hover:bg-gray-600 text-white font-bold py-2 px-4 rounded" variant="outline">
              Kayıt Ol
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
