"""Minimal reader for the New York Fed's published ACM Daily BIFF8 worksheet."""
import struct
import datetime as dt
import math
from collections import Counter

FREE = 0xFFFFFFFF
END = 0xFFFFFFFE


def u16(b, off=0): return struct.unpack_from('<H', b, off)[0]
def u32(b, off=0): return struct.unpack_from('<I', b, off)[0]


def get_workbook_stream(data):
    assert data[:8] == bytes.fromhex('d0cf11e0a1b11ae1')
    sector_size = 1 << u16(data, 30)
    def sector(idx):
        assert 0 <= idx < len(data) // sector_size - 1, idx
        return data[(idx + 1) * sector_size:(idx + 2) * sector_size]
    difat = list(struct.unpack_from('<109I', data, 76))
    next_difat = u32(data, 68)
    for _ in range(u32(data, 72)):
        chunk = sector(next_difat)
        links = struct.unpack('<' + 'I' * (sector_size // 4), chunk)
        difat.extend(links[:-1])
        next_difat = links[-1]
    fat_sectors = [x for x in difat if x != FREE]
    assert len(fat_sectors) == u32(data, 44)
    fat = []
    for sid in fat_sectors:
        fat.extend(struct.unpack('<' + 'I' * (sector_size // 4), sector(sid)))
    def stream(first):
        buf = []
        visited = set()
        while first not in (END, FREE):
            assert first not in visited, 'FAT cycle'
            visited.add(first)
            buf.append(sector(first))
            first = fat[first]
        return b''.join(buf)
    directory = stream(u32(data, 48))
    entries = []
    for pos in range(0, len(directory), 128):
        entry = directory[pos:pos + 128]
        name_len = u16(entry, 64)
        if name_len == 0:
            continue
        name = entry[:name_len-2].decode('utf-16le')
        typ = entry[66]
        first = u32(entry, 116)
        size = struct.unpack_from('<Q', entry, 120)[0]
        entries.append({'name': name, 'type': typ, 'start': first, 'bytes': size})
        if name in ('Workbook', 'Book'):
            assert size >= u32(data, 56), 'Unexpected mini-stream workbook'
            workbook = stream(first)[:size]
    return workbook, entries


def records(stream, start=0):
    pos = start
    while pos + 4 <= len(stream):
        tag, size = struct.unpack_from('<HH', stream, pos)
        if tag == size == 0:
            break
        payload = stream[pos+4:pos+4+size]
        assert len(payload) == size
        yield pos, tag, payload
        pos += size + 4


class Segmented:
    def __init__(self, parts):
        self.parts = parts
        self.part = 0
        self.off = 0
    def read(self, size):
        result = b''
        while len(result) < size:
            remain = len(self.parts[self.part]) - self.off
            if not remain:
                self.part += 1
                self.off = 0
                continue
            take = min(remain, size - len(result))
            result += self.parts[self.part][self.off:self.off+take]
            self.off += take
        return result
    def chars(self, count, wide):
        result = ''
        while count:
            remain = len(self.parts[self.part]) - self.off
            if not remain:
                self.part += 1
                self.off = 0
                wide = bool(self.read(1)[0] & 1)
                remain = len(self.parts[self.part]) - self.off
            width = 2 if wide else 1
            available = remain // width
            assert available > 0
            take = min(available, count)
            raw = self.read(take * width)
            result += raw.decode('utf-16le' if wide else 'latin1')
            count -= take
        return result


def parse_sst(parts):
    reader = Segmented(parts)
    total, unique = struct.unpack('<II', reader.read(8))
    out = []
    for _ in range(unique):
        chars = u16(reader.read(2))
        flags = reader.read(1)[0]
        rich = u16(reader.read(2)) if flags & 8 else 0
        ext = u32(reader.read(4)) if flags & 4 else 0
        value = reader.chars(chars, bool(flags & 1))
        reader.read(4 * rich + ext)
        out.append(value)
    return out


def decode_rk(raw):
    if raw & 2:
        number = struct.unpack('<i', struct.pack('<I', raw))[0] >> 2
    else:
        number = struct.unpack('<d', struct.pack('<II', 0, raw & ~3))[0]
    return number / 100 if raw & 1 else number


def parse_sheet(stream, offset, sst):
    cells = {}
    record_counts = Counter()
    formulas = 0
    for pos, tag, p in records(stream, offset):
        record_counts[f'{tag:04X}'] += 1
        if tag == 0x000A:
            break
        if tag == 0x00FD:  # LABELSST
            row, col, xf, index = struct.unpack('<HHHI', p)
            cells[row, col] = sst[index]
        elif tag == 0x0203:  # NUMBER
            row, col, xf, value = struct.unpack('<HHHd', p)
            cells[row, col] = value
        elif tag == 0x027E:  # RK
            row, col, xf, raw = struct.unpack('<HHHI', p)
            cells[row, col] = decode_rk(raw)
        elif tag == 0x00BD:  # MULRK
            row, first_col = struct.unpack_from('<HH', p)
            last_col = u16(p, len(p)-2)
            assert len(p) == 6 + 6 * (last_col-first_col+1)
            for col in range(first_col, last_col+1):
                cells[row, col] = decode_rk(u32(p, 6+6*(col-first_col)))
        elif tag == 0x0204:  # LABEL
            row, col, xf, nchars = struct.unpack_from('<HHHH', p)
            wide = p[8] & 1
            cells[row, col] = p[9:9+nchars*(1+wide)].decode('utf-16le' if wide else 'latin1')
        elif tag == 0x0006:  # Formula cached numeric result
            formulas += 1
            row, col = struct.unpack_from('<HH', p)
            if p[12:14] == b'\xff\xff':
                cells[row, col] = None
            else:
                cells[row, col] = struct.unpack_from('<d', p, 6)[0]
        elif tag == 0x0205:  # BOOLERR
            row, col, xf, value, is_error = struct.unpack('<HHHBB', p)
            cells[row, col] = None if is_error else bool(value)
    return cells, dict(record_counts), formulas


def read_daily(content):
    stream, entries = get_workbook_stream(content)
    globals_records = []
    for record in records(stream):
        globals_records.append(record)
        if record[1] == 0x000A:
            break
    sst = []
    sheets = []
    date1904 = False
    for i, (pos, tag, payload) in enumerate(globals_records):
        if tag == 0x0085:
            offset = u32(payload)
            count = payload[6]
            wide = payload[7] & 1
            name = payload[8:8 + count * (1 + wide)].decode('utf-16le' if wide else 'latin1')
            sheets.append({'name': name, 'offset': offset, 'state': payload[4], 'type': payload[5]})
        elif tag == 0x0022:
            date1904 = bool(u16(payload))
        elif tag == 0x00FC:
            parts = [payload]
            j = i+1
            while j < len(globals_records) and globals_records[j][1] == 0x003C:
                parts.append(globals_records[j][2])
                j += 1
            sst = parse_sst(parts)
    epoch = dt.datetime(1904, 1, 1) if date1904 else dt.datetime(1899, 12, 30)
    sheet = next(s for s in sheets if s['name'].strip().lower() == 'acm daily')
    cells, _, _ = parse_sheet(stream, sheet['offset'], sst)
    codes = ('ACMY10', 'ACMRNY10', 'ACMTP10')
    max_row = max(row for row, col in cells)
    max_col = max(col for row, col in cells)
    for r in range(min(max_row,20)+1):
        headers = {str(cells.get((r,c), '')).strip().upper():c for c in range(max_col+1)}
        if all(code in headers for code in ('DATE', *codes)):
            break
    else:
        raise ValueError('ACM Daily column labels changed')
    result = {}
    for row in range(r+1, max_row+1):
        raw_date = cells.get((row, headers['DATE']))
        if not raw_date:
            continue
        if isinstance(raw_date, (int, float)):
            date = (epoch + dt.timedelta(days=raw_date)).date().isoformat()
        else:
            try:
                date = dt.date.fromisoformat(raw_date[:10]).isoformat()
            except ValueError:
                date = dt.datetime.strptime(raw_date, '%d-%b-%Y').date().isoformat()
        values = [cells.get((row, headers[c])) for c in codes]
        if any(v is None for v in values):
            continue
        if date in result or not all(math.isfinite(v) for v in values):
            raise ValueError(f'Invalid or duplicate daily ACM record on {date}')
        result[date] = values
    return result
