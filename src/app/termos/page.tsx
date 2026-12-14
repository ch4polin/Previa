export const metadata = { title: "Termos e remoção de conteúdo — VIPFlix" };

const SECTIONS = [
  ["Conteúdo proibido", "É proibido qualquer conteúdo com menores, sem consentimento, com violência real ou que viole direitos autorais."],
  ["Denúncia e remoção", "Use o botão de bandeira no conteúdo ou o chat de suporte. Quem aparece em um conteúdo pode pedir a remoção a qualquer momento."],
  ["Privacidade", "Guardamos dados de acesso (IP, sessão), perfil, interações e os dados informados no pagamento, para operar o serviço."],
];

export default function Termos() {
  return (
    <main className="max-w-lg mx-auto px-5 py-10 space-y-5">
      <h1 className="text-xl font-semibold">Termos e remoção de conteúdo</h1>
      {SECTIONS.map(([t, d]) => (
        <section key={t}>
          <h2 className="font-semibold text-sm">{t}</h2>
          <p className="text-sm text-zinc-400">{d}</p>
        </section>
      ))}
      <a href="/" className="text-sm text-pink-300">Voltar</a>
    </main>
  );
}
