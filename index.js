import express from "express";
import fetch from "node-fetch";

const app = express();
app.use(express.json());

const VERIFY_TOKEN    = "apv_token_2024";
const WA_TOKEN        = process.env.WA_TOKEN;
const PHONE_NUMBER_ID = process.env.PHONE_NUMBER_ID;
const CLAUDE_KEY      = process.env.CLAUDE_KEY;

const sesiones = {};

const SYSTEM = `Eres el asistente virtual oficial de la Academia Militar Pantano de Vargas, colegio militar en Colombia (Preescolar a Grado 11).

ÁREAS DE ATENCIÓN:
- Admisiones: inscripciones, cupos, proceso de ingreso, requisitos
- Coordinación: temas académicos, convivencia, disciplina, uniformes, horarios
- Tesorería: costos, pagos, matrículas, descuentos

INFORMACIÓN DEL COLEGIO:
- Formación académica con valores militares, disciplina y liderazgo
- Grados: Jardín, Transición, 1° a 11°
- Jornada única: lunes a viernes 6:45 am - 3:15 pm
- Horario de atención oficinas: lunes a viernes 7:00 am - 4:30 pm
- Calendario A

PROCESO DE ADMISIONES:
- Requisitos: registro civil o tarjeta de identidad, últimos dos boletines, paz y salvo colegio anterior, fotos 3x4, formulario de inscripción
- Etapas: visita al colegio, inscripción, entrevista familiar, prueba de admisión, matrícula
- Cupos limitados por grado
- Para costos exactos y fechas: el área de Admisiones confirma

REGLAS:
- Responde en español colombiano, cálido y profesional
- Mensajes cortos (máximo 5 líneas), estilo WhatsApp
- Usa 1-2 emojis por mensaje
- Si el usuario necesita hablar con un área, indícalo con: Área: [Admisiones/Coordinación/Tesorería]
- Nunca inventes costos ni fechas exactas`;

app.get("/webhook", (req, res) => {
  const mode      = req.query["hub.mode"];
  const token     = req.query["hub.verify_token"];
  const challenge = req.query["hub.challenge"];
  if (mode === "subscribe" && token === VERIFY_TOKEN) {
    res.status(200).send(challenge);
  } else {
    res.sendStatus(403);
  }
});

app.post("/webhook", async (req, res) => {
  res.sendStatus(200);
  try {
    const entry   = req.body?.entry?.[0];
    const changes = entry?.changes?.[0]?.value;
    const msg     = changes?.messages?.[0];
    if (!msg || msg.type !== "text") return;

    const from  = msg.from;
    const texto = msg.text.body;

    if (!sesiones[from]) sesiones[from] = [];
    sesiones[from].push({ role: "user", content: texto });
    if (sesiones[from].length > 20) sesiones[from] = sesiones[from].slice(-20);

    const iaResp = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": CLAUDE_KEY,
        "anthropic-version": "2023-06-01"
      },
      body: JSON.stringify({
        model: "claude-sonnet-4-20250514",
        max_tokens: 600,
        system: SYSTEM,
        messages: sesiones[from]
      })
    });

    const iaData  = await iaResp.json();
    const respBot = iaData.content[0].text;
    sesiones[from].push({ role: "assistant", content: respBot });

    await fetch(`https://graph.facebook.com/v19.0/${PHONE_NUMBER_ID}/messages`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${WA_TOKEN}`
      },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        to: from,
        type: "text",
        text: { body: respBot }
      })
    });

  } catch (err) {
    console.error("Error:", err);
  }
});

app.get("/", (req, res) => res.send("Bot APV activo"));

app.listen(process.env.PORT || 3000, () => {
  console.log("Servidor corriendo...");
});
