const {
    default: makeWASocket,
    useMultiFileAuthState,
    DisconnectReason,
} = require("@whiskeysockets/baileys")

const P = require("pino")
const qrcode = require("qrcode-terminal")
const cron = require("node-cron")

async function connect() {

    const { state, saveCreds } =
        await useMultiFileAuthState("auth_info")

    const sock = makeWASocket({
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

            console.log("✅ conectado")

            cron.schedule('*/1 * * * *', async () => {

                console.log('⏰ mensaje automático')

                await sock.sendMessage(
                    '59169603027@s.whatsapp.net',
                    {
                        text: 'Mensaje automático 😄'
                    }
                )

            })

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

    sock.ev.on("messages.upsert", async ({ messages }) => {

        const m = messages[0]

        if (!m.message) return

        const text =
            m.message.conversation ||
            m.message.extendedTextMessage?.text

        console.log(text)

        if (text === "hola") {

            await sock.sendMessage(
                m.key.remoteJid,
                { text: "Hola 😄" }
            )
        }
    })
}

connect()