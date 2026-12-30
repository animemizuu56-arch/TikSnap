ERRORS = {
    "INVALID_URL": (400, "URL tidak valid. Tempel tautan lengkap dari TikTok atau Instagram."),
    "UNSUPPORTED": (400, "Platform belum didukung. Hanya TikTok dan Instagram."),
    "NOT_FOUND": (404, "Media tidak ditemukan atau sudah dihapus."),
    "PRIVATE": (403, "Konten ini privat atau dibatasi. TikSnap.io hanya memproses konten publik."),
    "LOGIN_REQUIRED": (403, "Platform meminta login untuk konten ini, jadi tidak bisa diproses. TikSnap.io tidak meminta akun Anda."),
    "EXTRACTOR": (502, "Extractor gagal membaca media. Platform mungkin sedang berubah; coba lagi nanti."),
    "NETWORK": (502, "Koneksi ke platform gagal. Periksa jaringan server lalu coba lagi."),
    "TIMEOUT": (504, "Waktu proses habis. Coba lagi sebentar lagi."),
    "BUSY": (503, "Server sedang sibuk. Coba lagi beberapa saat."),
    "RATE_LIMIT": (429, "Terlalu banyak permintaan. Tunggu satu menit."),
    "TOO_LARGE": (413, "Ukuran file melebihi batas server."),
    "BAD_MIME": (502, "Sumber mengirim jenis file yang tidak dikenali."),
    "EXPIRED": (410, "Sesi media sudah kedaluwarsa. Tempel ulang tautannya."),
    "PROCESS_FAILED": (500, "File gagal diproses."),
}


class AppError(Exception):
    def __init__(self, code: str, message: str | None = None):
        self.code = code
        self.status, default = ERRORS[code]
        self.message = message or default
        super().__init__(self.message)


def classify(text: str) -> str:
    """Map an extractor error message to our error code."""
    t = text.lower()
    rules = [
        ("PRIVATE", ("private", "not authorized", "authorizationerror", "permission to access")),
        ("NOT_FOUND", ("404", "not found", "notfounderror", "removed", "deleted", "unavailable", "does not exist", "status code 10204")),
        ("LOGIN_REQUIRED", ("401", "unauthorized", "login", "log in", "logged in", "log into", "cookies", "authrequired", "rate-limit reached")),
        ("TIMEOUT", ("timed out", "timeout")),
        ("RATE_LIMIT", ("429", "too many requests")),
        ("NETWORK", ("connection", "resolve", "network", "proxy", "tunnel", "ssl", "urlopen")),
    ]
    for code, needles in rules:
        if any(n in t for n in needles):
            return code
    return "EXTRACTOR"
