// Protection par mot de passe (HTTP Basic Auth) via Edge Function Netlify.
// Identifiant / mot de passe via variables d'environnement Netlify :
//   SITE_USER (optionnel, defaut "admin") et SITE_PASSWORD (requis).
// Ne JAMAIS ecrire le mot de passe ici ni dans le depot.
//
// Liens de partage : /partage/<slug>/ ne sert qu'une page autonome (la timeline du projet).
// Elle s'ouvre avec le compte du site OU avec un compte de partage propre au projet :
//   PARTAGE_<SLUG>_PASSWORD  (ex. PARTAGE_DEMO_PASSWORD) : requis pour activer le partage
//   PARTAGE_<SLUG>_EXPIRE    (optionnel, date ISO, ex. 2026-12-15) : le compte de partage est refuse apres cette date
//   PARTAGE_USER             (optionnel, defaut "partage")
// Le compte de partage n'ouvre RIEN d'autre que /partage/<slug>/. Sans la variable, le partage est ferme.
//
// IMPORTANT : l'en-tete WWW-Authenticate n'accepte que de l'ASCII.
// Le "realm" doit donc rester sans accent ni caractere special.

const safeEqual = (a, b) => {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
  let r = 0;
  for (let k = 0; k < a.length; k++) r |= a.charCodeAt(k) ^ b.charCodeAt(k);
  return r === 0;
};

const lireBasic = (request) => {
  const header = request.headers.get("authorization") || "";
  const [scheme, encoded] = header.split(" ");
  if (scheme !== "Basic" || !encoded) return null;
  let decoded = "";
  try {
    // atob -> octets ; on re-decode en UTF-8 pour gerer les accents dans le mot de passe saisi.
    const bytes = Uint8Array.from(atob(encoded), (c) => c.charCodeAt(0));
    decoded = new TextDecoder("utf-8").decode(bytes);
  } catch (_) {
    return null;
  }
  const i = decoded.indexOf(":");
  if (i === -1) return null;
  return { u: decoded.slice(0, i), p: decoded.slice(i + 1) };
};

export default async (request, context) => {
  const USER = Deno.env.get("SITE_USER") || "admin";
  const PASS = Deno.env.get("SITE_PASSWORD");

  // Si aucun mot de passe n'est configure, on bloque par securite.
  if (!PASS) {
    return new Response(
      "Configuration manquante : definir SITE_PASSWORD dans Netlify.",
      { status: 503 }
    );
  }

  const ident = lireBasic(request);
  const chemin = new URL(request.url).pathname;
  const m = chemin.match(/^\/partage\/([a-z0-9-]+)(\/|\/index\.html)?$/);

  // Compte du site : acces a tout.
  if (ident && safeEqual(ident.u, USER) && safeEqual(ident.p, PASS)) {
    return context.next();
  }

  // Compte de partage : uniquement la page /partage/<slug>/ du projet correspondant.
  if (m) {
    const cle = "PARTAGE_" + m[1].toUpperCase().replace(/-/g, "_");
    const pPass = Deno.env.get(cle + "_PASSWORD");
    const pExp = Deno.env.get(cle + "_EXPIRE");
    const pUser = Deno.env.get("PARTAGE_USER") || "partage";
    const expire = pExp && !Number.isNaN(Date.parse(pExp)) && Date.now() > Date.parse(pExp) + 86400000;
    if (pPass && !expire && ident && safeEqual(ident.u, pUser) && safeEqual(ident.p, pPass)) {
      const reponse = await context.next();
      reponse.headers.set("Cache-Control", "no-store");
      reponse.headers.set("X-Robots-Tag", "noindex, nofollow, noarchive");
      reponse.headers.set("Referrer-Policy", "no-referrer");
      return reponse;
    }
    return new Response("Acces restreint - lien de partage : authentification requise.", {
      status: 401,
      headers: {
        "WWW-Authenticate": 'Basic realm="Partage timeline ' + m[1] + '", charset="UTF-8"',
        "Cache-Control": "no-store",
      },
    });
  }

  // realm STRICTEMENT ASCII (sinon erreur "Value is not a valid ByteString").
  return new Response("Acces restreint - authentification requise.", {
    status: 401,
    headers: {
      "WWW-Authenticate": 'Basic realm="Acces restreint", charset="UTF-8"',
      "Cache-Control": "no-store",
    },
  });
};
