const express = require('express');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const cors = require('cors');
const { splitQuery } = require('dbgate-query-splitter');

const app = express();
const PORT = process.env.PORT || 3000;

// Configurar middleware
app.use(cors());
app.use(express.json());
app.use(express.static('public'));

// Configurar multer para manejar la subida de archivos
// Usamos almacenamiento en disco para archivos grandes
const upload = multer({
  storage: multer.diskStorage({
    destination: (req, file, cb) => {
      cb(null, tempDir);
    },
    filename: (req, file, cb) => {
      // Generar nombre único para evitar conflictos
      const uniqueName = `${Date.now()}_${file.originalname}`;
      cb(null, uniqueName);
    }
  }),
  fileFilter: (req, file, cb) => {
    // Solo permitir archivos .sql
    if (file.mimetype === 'text/plain' || file.originalname.endsWith('.sql')) {
      cb(null, true);
    } else {
      cb(new Error('Solo se permiten archivos SQL'), false);
    }
  },
  limits: {
    fileSize: 1024 * 1024 * 1024 // Límite de 1GB
  }
});

// Crear directorio temporal si no existe
const tempDir = path.join(__dirname, 'temp');
if (!fs.existsSync(tempDir)) {
  fs.mkdirSync(tempDir);
}

/**
 * Función para dividir archivos SQL usando streaming para archivos grandes
 * Solo modifica INSERT muy grandes, todo lo demás se mantiene exactamente igual
 * @param {string} filePath - Ruta del archivo SQL
 * @param {string} outputPath - Ruta del archivo de salida
 * @param {number} maxPacketSize - Tamaño máximo por consulta (por defecto 1MB)
 * @returns {Promise<void>} - Promise que se resuelve cuando termina el procesamiento
 */
async function splitSQL(filePath, outputPath, maxPacketSize = 1024 * 1024) {
  return new Promise((resolve, reject) => {
    let currentStatement = '';
    let inString = false;
    let stringChar = '';
    let inComment = false;
    let commentType = '';
    
    // Crear stream de escritura
    const writeStream = fs.createWriteStream(outputPath, { encoding: 'utf8' });
    
    // Crear stream de lectura para archivos grandes
    const readStream = fs.createReadStream(filePath, { 
      encoding: 'utf8',
      highWaterMark: 64 * 1024 // 64KB chunks para mejor rendimiento
    });
    
    readStream.on('data', (chunk) => {
      for (let i = 0; i < chunk.length; i++) {
        const char = chunk[i];
        const nextChar = chunk[i + 1] || '';
        const prevChar = chunk[i - 1] || '';
        
        // Manejar strings (comillas simples y dobles)
        if ((char === "'" || char === '"') && !inComment) {
          if (!inString) {
            inString = true;
            stringChar = char;
          } else if (stringChar === char && prevChar !== '\\') {
            inString = false;
          }
        }
        
        // Manejar comentarios de línea (--)
        if (char === '-' && nextChar === '-' && !inString && !inComment) {
          inComment = true;
          commentType = '--';
          currentStatement += char + nextChar;
          i++; // Saltar el siguiente guión
          continue;
        }
        
        // Manejar comentarios de bloque (/* */)
        if (char === '/' && nextChar === '*' && !inString && !inComment) {
          inComment = true;
          commentType = '/*';
          currentStatement += char + nextChar;
          i++; // Saltar el asterisco
          continue;
        }
        
        // Salir de comentarios de línea
        if (inComment && commentType === '--' && char === '\n') {
          inComment = false;
          commentType = '';
          currentStatement += char;
          continue;
        }
        
        // Salir de comentarios de bloque
        if (inComment && commentType === '/*' && char === '*' && nextChar === '/') {
          inComment = false;
          commentType = '';
          currentStatement += char + nextChar;
          i++; // Saltar la barra
          continue;
        }
        
        // Si estamos en un comentario, agregar el carácter tal como está
        if (inComment) {
          currentStatement += char;
          continue;
        }
        
        // Si estamos en un string, agregar el carácter sin procesar
        if (inString) {
          currentStatement += char;
          continue;
        }
        
        // Detectar fin de declaración (;)
        if (char === ';') {
          currentStatement += char;
          const trimmedStatement = currentStatement.trim();
          
          if (trimmedStatement.length > 0) {
            // Solo procesar INSERT muy grandes, todo lo demás se mantiene exactamente igual
            const processedStatement = processLargeInsert(trimmedStatement, maxPacketSize);
            writeStream.write(processedStatement);
          }
          currentStatement = '';
        } else {
          currentStatement += char;
        }
      }
    });
    
    readStream.on('end', () => {
      // Agregar la última declaración si no termina con ;
      const trimmedStatement = currentStatement.trim();
      if (trimmedStatement.length > 0) {
        const processedStatement = processLargeInsert(trimmedStatement, maxPacketSize);
        writeStream.write(processedStatement);
      }
      
      writeStream.end();
    });
    
    writeStream.on('finish', () => {
      resolve();
    });
    
    readStream.on('error', (error) => {
      writeStream.end();
      reject(error);
    });
    
    writeStream.on('error', (error) => {
      reject(error);
    });
  });
}

/**
 * Procesa una declaración SQL, dividiendo INSERT muy grandes
 * @param {string} statement - Declaración SQL completa
 * @param {number} maxPacketSize - Tamaño máximo por consulta
 * @returns {string} - SQL procesado (puede ser múltiples declaraciones)
 */
function processLargeInsert(statement, maxPacketSize) {
  // Solo procesar INSERT INTO, todo lo demás se mantiene exactamente igual
  if (!statement.toUpperCase().includes('INSERT INTO')) {
    return statement + '\n'; // Mantener CREATE, UPDATE, DELETE, etc. tal como están
  }
  
  // Solo dividir INSERT muy grandes (que excedan el límite)
  if (statement.length < maxPacketSize) {
    return statement + '\n'; // Mantener INSERT pequeños tal como están
  }
  
  // Buscar el patrón INSERT INTO tabla (columnas) VALUES
  const insertMatch = statement.match(/INSERT\s+INTO\s+(\w+)\s*\(([^)]+)\)\s+VALUES\s*(.+)/i);
  if (!insertMatch) {
    return statement;
  }
  
  const tableName = insertMatch[1];
  const columns = insertMatch[2];
  const valuesPart = insertMatch[3];
  
  // Extraer valores individuales
  const values = extractValues(valuesPart);
  
  // Dividir en lotes que no excedan maxPacketSize
  const batches = [];
  let currentBatch = [];
  let currentBatchSize = 0;
  const insertPrefix = `INSERT INTO ${tableName} (${columns}) VALUES `;
  const prefixSize = insertPrefix.length;
  
  for (const value of values) {
    const valueSize = value.length + 2; // +2 para la coma y espacio
    
    // Si agregar este valor excedería el límite, crear nuevo lote
    if (currentBatchSize + valueSize + prefixSize > maxPacketSize && currentBatch.length > 0) {
      batches.push(currentBatch);
      currentBatch = [value];
      currentBatchSize = valueSize;
    } else {
      currentBatch.push(value);
      currentBatchSize += valueSize;
    }
  }
  
  // Agregar el último lote
  if (currentBatch.length > 0) {
    batches.push(currentBatch);
  }
  
  // Crear las declaraciones INSERT divididas
  return batches.map(batch => 
    `${insertPrefix}${batch.join(', ')};`
  ).join('\n') + '\n';
}

/**
 * Extrae los valores de una cadena VALUES
 * @param {string} valuesPart - Parte de la cadena que contiene los valores
 * @returns {string[]} - Array de valores individuales
 */
function extractValues(valuesPart) {
  const values = [];
  let currentValue = '';
  let parenthesesCount = 0;
  let inString = false;
  let stringChar = '';
  
  for (let i = 0; i < valuesPart.length; i++) {
    const char = valuesPart[i];
    
    // Manejar strings
    if ((char === "'" || char === '"') && !inString) {
      inString = true;
      stringChar = char;
    } else if (char === stringChar && valuesPart[i - 1] !== '\\') {
      inString = false;
    }
    
    // Contar paréntesis
    if (char === '(' && !inString) {
      parenthesesCount++;
    } else if (char === ')' && !inString) {
      parenthesesCount--;
    }
    
    currentValue += char;
    
    // Si encontramos una coma fuera de paréntesis y strings, es un separador de valores
    if (char === ',' && parenthesesCount === 0 && !inString) {
      values.push(currentValue.trim());
      currentValue = '';
    }
  }
  
  // Agregar el último valor
  if (currentValue.trim()) {
    values.push(currentValue.trim());
  }
  
  return values;
}

// Ruta principal que sirve la interfaz web
app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// Ruta para procesar el archivo SQL subido
app.post('/upload', upload.single('sqlFile'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'No se subió ningún archivo' });
    }

    const uploadedFilePath = req.file.path;
    const fileName = req.file.originalname.replace('.sql', '');
    
    // Obtener el tamaño máximo del paquete desde el frontend (por defecto 1MB)
    const maxPacketSize = parseInt(req.body.maxPacketSize) || 1024 * 1024;

    // Crear un solo archivo con el SQL procesado
    const outputFileName = `${fileName}_processed.sql`;
    const outputPath = path.join(tempDir, outputFileName);
    
    // Procesar el SQL detectando consultas grandes
    // Similar a max_allowed_packet, divide solo INSERT muy grandes
    await splitSQL(uploadedFilePath, outputPath, maxPacketSize);

    // Verificar que el archivo se creó correctamente
    if (!fs.existsSync(outputPath) || fs.statSync(outputPath).size === 0) {
      return res.status(400).json({ error: 'No se encontraron declaraciones SQL válidas' });
    }
    
    // Crear URL para descarga
    const downloadUrl = `/download/${encodeURIComponent(outputFileName)}`;
    const fileSize = fs.statSync(outputPath).size;
    const fileInfo = {
      filename: outputFileName,
      url: downloadUrl,
      size: fileSize
    };

    // Limpiar el archivo subido temporal
    try {
      fs.unlinkSync(uploadedFilePath);
    } catch (cleanupError) {
      console.warn('No se pudo limpiar el archivo temporal:', cleanupError.message);
    }

    res.json({
      success: true,
      message: `Archivo procesado exitosamente (límite: ${formatBytes(maxPacketSize)})`,
      files: [fileInfo],
      totalStatements: 1,
      maxPacketSize: maxPacketSize
    });

  } catch (error) {
    console.error('Error procesando archivo:', error);
    res.status(500).json({ error: 'Error procesando el archivo SQL' });
  }
});

/**
 * Formatea bytes en formato legible
 * @param {number} bytes - Bytes a formatear
 * @returns {string} - String formateado
 */
function formatBytes(bytes) {
  if (bytes === 0) return '0 Bytes';
  const k = 1024;
  const sizes = ['Bytes', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
}

// Ruta para descargar archivos divididos
app.get('/download/:filename', (req, res) => {
  const filename = decodeURIComponent(req.params.filename);
  const filePath = path.join(tempDir, filename);

  // Verificar que el archivo existe y está en el directorio temporal
  if (!fs.existsSync(filePath) || !filePath.startsWith(tempDir)) {
    return res.status(404).json({ error: 'Archivo no encontrado' });
  }

  // Configurar headers para descarga
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.setHeader('Content-Type', 'application/sql');
  
  // Enviar el archivo
  res.sendFile(filePath);
});

// Ruta para limpiar archivos temporales (opcional)
app.post('/cleanup', (req, res) => {
  try {
    const files = fs.readdirSync(tempDir);
    files.forEach(file => {
      const filePath = path.join(tempDir, file);
      fs.unlinkSync(filePath);
    });
    res.json({ success: true, message: 'Archivos temporales eliminados' });
  } catch (error) {
    res.status(500).json({ error: 'Error limpiando archivos temporales' });
  }
});

// Manejo de errores
app.use((error, req, res, next) => {
  console.error('Error:', error);
  res.status(500).json({ error: error.message || 'Error interno del servidor' });
});

// Iniciar servidor
app.listen(PORT, () => {
  console.log(`Servidor corriendo en http://localhost:${PORT}`);
  console.log('Interfaz web disponible en la ruta principal');
});
