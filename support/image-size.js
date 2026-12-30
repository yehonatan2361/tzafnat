export function readImageSize(buffer) {
   if (buffer.length > 24 && buffer.readUInt32BE(0) === 0x89504e47) {
      return { format: "png", width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20) };
   }
   if (buffer.length > 4 && buffer[0] === 0xff && buffer[1] === 0xd8) return readJpegSize(buffer);
   if (buffer.length > 30 && buffer.toString("ascii", 0, 4) === "RIFF" && buffer.toString("ascii", 8, 12) === "WEBP") return readWebpSize(buffer);
   return null;
}

function readJpegSize(buffer) {
   let offset = 2;
   while (offset < buffer.length - 9) {
      if (buffer[offset] !== 0xff) {
         offset += 1;
         continue;
      }
      const marker = buffer[offset + 1];
      const isFrameMarker = marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker);
      if (isFrameMarker) return { format: "jpeg", height: buffer.readUInt16BE(offset + 5), width: buffer.readUInt16BE(offset + 7) };
      offset += 2 + buffer.readUInt16BE(offset + 2);
   }
   return null;
}

function readWebpSize(buffer) {
   const chunk = buffer.toString("ascii", 12, 16);
   if (chunk === "VP8 ") return { format: "webp", width: buffer.readUInt16LE(26) & 0x3fff, height: buffer.readUInt16LE(28) & 0x3fff };
   if (chunk === "VP8L") {
      const bits = buffer.readUInt32LE(21);
      return { format: "webp", width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 };
   }
   if (chunk === "VP8X") return { format: "webp", width: buffer.readUIntLE(24, 3) + 1, height: buffer.readUIntLE(27, 3) + 1 };
   return null;
}

export function readIcoSizes(buffer) {
   if (buffer.length < 6 || buffer.readUInt16LE(0) !== 0 || buffer.readUInt16LE(2) !== 1) return null;
   const entryCount = buffer.readUInt16LE(4);
   const sizes = [];
   for (let index = 0; index < entryCount; index += 1) {
      const offset = 6 + index * 16;
      const width = buffer[offset] || 256;
      const height = buffer[offset + 1] || 256;
      sizes.push(`${width}x${height}`);
   }
   return sizes;
}
