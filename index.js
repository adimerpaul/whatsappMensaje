const {
    default: makeWASocket,
    useMultiFileAuthState,
    DisconnectReason,
} = require("@whiskeysockets/baileys")

const P = require("pino")
const qrcode = require("qrcode-terminal")
const express = require("express")
const cors = require("cors")

const app = express()

app.use(cors())
app.use(express.json())

let sock

async function connect() {

    const { state, saveCreds } =
        await useMultiFileAuthState("auth_info")

    sock = makeWASocket({
        auth: state,
        logger: P({ level: "silent" })
    })

    sock.ev.on("creds.update", saveCreds)

    sock.ev.on("connection.update", (update) => {

        const { connection, qr, lastDisconnect } = update

        if (qr) {
            qrcode.generate(qr, { small: true })
        }

        if (connection === "open") {
            console.log("✅ WhatsApp conectado")
        }

        if (connection === "close") {

            const shouldReconnect =
                lastDisconnect?.error?.output?.statusCode !==
                DisconnectReason.loggedOut

            console.log("❌ desconectado")

            if (shouldReconnect) {
                connect()
            }
        }
    })
}

connect()

app.post("/send-message", async (req, res) => {

    try {

        const { number, message } = req.body

        if (!number || !message) {
            return res.status(400).json({
                ok: false,
                message: "Faltan datos"
            })
        }

        const phone =
            number + "@s.whatsapp.net"

        await sock.sendMessage(phone, {
            text: message
        })

        res.json({
            ok: true,
            message: "Mensaje enviado"
        })

    } catch (error) {

        console.log(error)

        res.status(500).json({
            ok: false,
            error: error.message
        })
    }
})

app.listen(3100, () => {
    console.log("🚀 API funcionando en puerto http://localhost:3100")
})