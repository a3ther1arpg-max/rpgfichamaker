import { supabase } from "@/integrations/supabase/client";

/** Envia uma imagem (até 5 MB) para o bucket público de imagens, na pasta do usuário. Retorna a URL pública. */
export async function uploadImage(file: File, folder = ""): Promise<string> {
  if (!file.type.startsWith("image/")) throw new Error("Escolha uma imagem.");
  if (file.size > 5 * 1024 * 1024) throw new Error("Imagem acima de 5 MB.");
  const { data: u } = await supabase.auth.getUser();
  if (!u.user) throw new Error("Sessão expirada.");
  const ext = file.type.split("/")[1]?.replace("jpeg", "jpg") ?? "png";
  const path = `${u.user.id}/${folder ? `${folder}/` : ""}${crypto.randomUUID()}.${ext}`;
  const { error } = await supabase.storage
    .from("avatars")
    .upload(path, file, { contentType: file.type });
  if (error) throw error;
  return supabase.storage.from("avatars").getPublicUrl(path).data.publicUrl;
}
