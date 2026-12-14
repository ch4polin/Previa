import { notFound } from "next/navigation";
import LandingPage from "../page";
import { getLandingBySlug } from "@/lib/landing-pages";

export const dynamic = "force-dynamic";

/** Landing extra com slug único (ex.: /maria). Slug inexistente ou desativado → 404. */
export default async function SlugLanding({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  if (!(await getLandingBySlug(slug).catch(() => null))) notFound();
  return <LandingPage />;
}
