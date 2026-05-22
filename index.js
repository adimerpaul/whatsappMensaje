const {
    default: makeWASocket,
    useMultiFileAuthState,
    DisconnectReason,
} = require("@whiskeysockets/baileys")

const P = require("pino")
const qrcode = require("qrcode-terminal")
const express = require("express")
const cors = require("cors")
const multer = require("multer")
const fs = require("fs")

const app = express()

app.use(cors())
app.use(express.json())
app.use(express.urlencoded({ extended: true }))

// Configurar multer para recibir archivos
const storage = multer.diskStorage({
    destination: function (req, file, cb) {
        const uploadDir = "uploads"
        if (!fs.existsSync(uploadDir)) {
            fs.mkdirSync(uploadDir)
        }
        cb(null, uploadDir)
    },
    filename: function (req, file, cb) {
        cb(null, Date.now() + "-" + file.originalname)
    }
})

const upload = multer({ 
    storage: storage,
    limits: { fileSize: 25 * 1024 * 1024 }, // Límite 25MB
    fileFilter: (req, file, cb) => {
        const allowedTypes = ['application/pdf', 'image/jpeg', 'image/png', 'image/jpg']
        if (allowedTypes.includes(file.mimetype)) {
            cb(null, true)
        } else {
            cb(new Error('Tipo de archivo no permitido'), false)
        }
    }
})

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

// Endpoint para enviar mensaje con o sin archivo
app.post("/send-message", upload.single("file"), async (req, res) => {

    try {
        const { number, message } = req.body
        const file = req.file

        if (!number) {
            return res.status(400).json({
                ok: false,
                message: "El número es obligatorio"
            })
        }

        if (!message && !file) {
            return res.status(400).json({
                ok: false,
                message: "Debes proporcionar un mensaje o un archivo"
            })
        }

        const phone = number + "@s.whatsapp.net"

        // Caso 1: Solo texto
        if (message && !file) {
            await sock.sendMessage(phone, {
                text: message
            })
        }
        // Caso 2: Solo archivo (sin texto)
        else if (file && !message) {
            const fileBuffer = fs.readFileSync(file.path)
            
            if (file.mimetype === 'application/pdf') {
                await sock.sendMessage(phone, {
                    document: fileBuffer,
                    mimetype: 'application/pdf',
                    fileName: file.originalname
                })
            } else if (file.mimetype.startsWith('image/')) {
                await sock.sendMessage(phone, {
                    image: fileBuffer
                })
            }
            
            fs.unlinkSync(file.path)
        }
        // Caso 3: Texto + Archivo juntos (EN EL MISMO MENSAJE)
        else if (message && file) {
            const fileBuffer = fs.readFileSync(file.path)
            
            if (file.mimetype === 'application/pdf') {
                // Enviar PDF con caption (texto)
                await sock.sendMessage(phone, {
                    document: fileBuffer,
                    mimetype: 'application/pdf',
                    fileName: file.originalname,
                    caption: message  // El texto va como caption del PDF
                })
            } else if (file.mimetype.startsWith('image/')) {
                // Enviar imagen con caption (texto)
                await sock.sendMessage(phone, {
                    image: fileBuffer,
                    caption: message  // El texto va como caption de la imagen
                })
            }
            
            fs.unlinkSync(file.path)
        }

        res.json({
            ok: true,
            message: "Mensaje enviado correctamente",
            hasFile: !!file,
            hasText: !!message
        })

    } catch (error) {
        console.log(error)
        
        // Limpiar archivo en caso de error
        if (req.file && fs.existsSync(req.file.path)) {
            fs.unlinkSync(req.file.path)
        }

        res.status(500).json({
            ok: false,
            error: error.message
        })
    }
})

app.listen(3100, () => {
    console.log("🚀 API funcionando en puerto http://localhost:3100")
})