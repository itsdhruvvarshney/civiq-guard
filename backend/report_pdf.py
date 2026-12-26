"""Small offline PDF renderer using standard PDF fonts and a paginated record layout."""

from textwrap import wrap

PAGE_WIDTH, PAGE_HEIGHT = 595, 842


def literal(value):
    punctuation = str.maketrans({"—": "-", "–": "-", "₹": "INR", "·": "|"})
    value = str(value).translate(punctuation)
    value = "".join(char if ord(char) >= 32 else " " for char in value)
    return (
        value.encode("cp1252", errors="replace")
        .replace(b"\\", b"\\\\")
        .replace(b"(", b"\\(")
        .replace(b")", b"\\)")
    )


def label(x, y, value, size=10, font=1, color="0.13 0.18 0.20"):
    prefix = f"BT /F{font} {size} Tf {color} rg {x} {y} Td (".encode()
    return prefix + literal(value) + b") Tj ET\n"


def render_pdf(title, headers, rows, metadata, methods):
    def header():
        return [
            b"0.12 0.17 0.19 rg 0 701 595 141 re f\n",
            b"0.95 0.65 0.28 rg 39 787 18 3 re f\n",
            label(39, 769, "CIVIQ GUARD", 13, 2, "1 1 1"),
            label(39, 737, title, 22, 2, "1 1 1"),
            label(39, 716, metadata, 9, 1, "0.82 0.89 0.9"),
        ]

    page = header()
    pages = []
    y = 673
    for line in wrap(methods, 89):
        page.append(label(39, y, line))
        y -= 15
    y -= 10

    for number, values in enumerate(rows, 1):
        lines = [
            line
            for line in wrap(
                "  |  ".join(
                    f"{name.replace('_', ' ')}: {value if value is not None else 'Unavailable'}"
                    for name, value in zip(headers, values)
                ),
                91,
            )
        ]
        for index, line in enumerate(lines):
            if y <= 55:
                pages.append(page)
                page = header()
                y = 668
            if index == 0:
                page.append(label(39, y, f"{number:04}", 8, 2, "0.19 0.38 0.36"))
            page.append(label(70, y, line, 9))
            y -= 13
        y -= 7

    if len(page) == len(header()) + len(wrap(methods, 89)) and not pages:
        page.append(label(39, y, "No records in this run."))
    pages.append(page)
    return assemble(pages)


def assemble(pages):
    refs = " ".join(f"{5 + 2 * index} 0 R" for index in range(len(pages)))
    objects = [
        b"<< /Type /Catalog /Pages 2 0 R >>",
        f"<< /Type /Pages /Count {len(pages)} /Kids [{refs}] >>".encode(),
        b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>",
        b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>",
    ]
    for index, page in enumerate(pages):
        content = b"".join(page) + label(
            39, 31, f"Operational report | {index + 1} / {len(pages)}", 8
        )
        objects.extend(
            [
                (
                    f"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 {PAGE_WIDTH} {PAGE_HEIGHT}] "
                    f"/Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents {6 + 2 * index} 0 R >>"
                ).encode(),
                f"<< /Length {len(content)} >>\nstream\n".encode()
                + content
                + b"endstream",
            ]
        )
    result = bytearray(b"%PDF-1.4\n%\xe2\xe3\xcf\xd3\n")
    offsets = []
    for index, obj in enumerate(objects, 1):
        offsets.append(len(result))
        result.extend(f"{index} 0 obj\n".encode() + obj + b"\nendobj\n")
    start = len(result)
    result.extend(f"xref\n0 {len(objects) + 1}\n0000000000 65535 f \n".encode())
    for offset in offsets:
        result.extend(f"{offset:010d} 00000 n \n".encode())
    result.extend(
        f"trailer\n<< /Size {len(objects) + 1} /Root 1 0 R >>\nstartxref\n{start}\n%%EOF\n".encode()
    )
    return bytes(result)
