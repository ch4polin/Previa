import { NextResponse } from "next/server";
import { exec } from "@/lib/db";
import { findAccess } from "@/lib/access";
import { getPlan } from "@/lib/plans-db";
import { createPix, getGateway } from "@/lib/syncpay";

export const dynamic = "force-dynamic";

const err = (m: string, s = 400) => NextResponse.json({ error: m }, { status: s });

export async function POST(req: Request) {
  try {
    const b = await req.json().catch(() => ({}));
    const plan = await getPlan(String(b.plan || ""));
    if (!plan || !plan.is_active || plan.final <= 0) return err("Plano inválido");
    const name = String(b.name || "").trim();
    const cpf = String(b.cpf || "").replace(/\D/g, "");
    const email = String(b.email || "").trim();
    const phone = String(b.phone || "").replace(/\D/g, "");
    if (name.length < 3) return err("Informe o nome completo");
    if (cpf.length !== 11) return err("CPF inválido");
    if (!/^\S+@\S+\.\S+$/.test(email)) return err("E-mail inválido");
    if (phone.length < 10) return err("Telefone inválido");

    const access = await findAccess(req);
    if (!access) return err("Sessão não encontrada. Volte ao início.", 401);
    const cfg = await getGateway();
    if (!cfg) return err("Pagamento indisponível: gateway não configurado.", 503);

    const origin = process.env.NEXT_PUBLIC_APP_URL || new URL(req.url).origin;
    const pix = await createPix(cfg, plan.final, `VIPFlix ${plan.label}`, `${origin.replace(/\/+$/, "")}/api/webhooks/syncpay`, {
      name,
      cpf,
      email,
      phone,
    });
    const id = crypto.randomUUID();
    await exec(
      `INSERT INTO payments (id, ip_hash, session_id, plan_id, amount, status, identifier, pix_code, payer_name)
       VALUES (?, ?, ?, ?, ?, 'pending', ?, ?, ?)`,
      id,
      access.ip_hash,
      access.session_id,
      plan.id,
      plan.final,
      pix.identifier,
      pix.pixCode,
      name
    );
    return NextResponse.json({ paymentId: id, pixCode: pix.pixCode, amount: plan.final, plan: plan.label });
  } catch (e) {
    return err(e instanceof Error ? e.message : "Erro ao gerar PIX", 500);
  }
}
