export const dynamic = "force-dynamic";

// Endpoint legado: arquivos locais antigos não são mais servidos por R2.
export async function GET() {
  return new Response("Armazenamento legado desativado. Use URLs do Supabase Storage.", { status: 410 });
}
