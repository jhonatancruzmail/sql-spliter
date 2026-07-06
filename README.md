# SQL Splitter

Una aplicación web moderna para dividir archivos SQL en declaraciones individuales usando la librería `dbgate-query-splitter`.


## Requisitos

- Node.js (versión 14 o superior)
- npm (incluido con Node.js)

## Instalación

1. **Clona o descarga el proyecto**
   ```bash
   git clone <url-del-repositorio>
   cd sqlspliter
   ```

2. **Instala las dependencias**
   ```bash
   npm install
   ```

3. **Inicia el servidor**
   ```bash
   npm start
   ```

4. **Abre tu navegador**
   Ve a `http://localhost:3000`

## Uso

### Subir un archivo SQL

1. **Arrastra y suelta** tu archivo SQL en el área de subida
2. **O haz clic** en "Seleccionar Archivo" para elegir desde tu computadora
3. **Haz clic** en "Dividir SQL" para procesar el archivo

### Descargar archivos divididos

- **Descarga individual**: Haz clic en "Descargar" junto a cada archivo
- **Descarga masiva**: Haz clic en "Descargar Todos" para descargar todos los archivos

### Tipos de archivo soportados

- Archivos `.sql`
- Archivos `.txt` con contenido SQL
- Tamaño máximo: 1GB

## Estructura del Proyecto

```
sqlspliter/
├── server.js         # Servidor Express principal
├── package.json      # Dependencias y scripts
├── public/           # Archivos estáticos del frontend
│   ├── index.html    # Página principal
│   ├── styles.css    # Estilos CSS
│   └── script.js     # Lógica del frontend
├── temp/             # Archivos temporales (se crea automáticamente)
└── README.md         # Este archivo
```


## Cómo Funciona

### Proceso de División SQL

1. **Subida del archivo**: El archivo se sube al servidor usando FormData
2. **Validación**: Se verifica el tipo y tamaño del archivo
3. **Procesamiento**: Se usa `dbgate-query-splitter` para dividir las declaraciones SQL
4. **Filtrado**: Se eliminan declaraciones vacías y comentarios
5. **Creación de archivos**: Cada declaración se guarda como archivo separado
6. **Descarga**: Los archivos están disponibles para descarga individual o masiva

### Librería dbgate-query-splitter

La librería `dbgate-query-splitter` es una herramienta especializada que:
- Divide archivos SQL basándose en delimitadores (principalmente `;`)
- Maneja correctamente strings y comentarios
- Preserva la estructura original del SQL
- Es eficiente y confiable

## 🚀 Scripts Disponibles

```bash
# Iniciar en modo desarrollo (con nodemon)
npm run dev

# Iniciar en modo producción
npm start
```

## 🔧 Configuración

### Variables de Entorno

Puedes configurar el puerto del servidor:

```bash
PORT=3000 npm start
```

### Límites de Archivo

Los límites actuales son:
- **Tamaño máximo**: 1GB
- **Tipos permitidos**: `.sql`, `.txt`
- **MIME types**: `text/plain`, `application/sql`

## Solución de Problemas

### Error: "No se encontraron declaraciones SQL válidas"
- Verifica que el archivo contenga declaraciones SQL válidas
- Asegúrate de que las declaraciones terminen con `;`

### Error: "El archivo es demasiado grande"
- Reduce el tamaño del archivo SQL
- Divide archivos grandes manualmente antes de procesar

### Error de conexión
- Verifica que el servidor esté corriendo en el puerto correcto
- Revisa la consola del navegador para errores de red


## Licencia

Este proyecto está bajo la Licencia MIT. Ver el archivo `LICENSE` para más detalles.

## Agradecimientos

- [dbgate-query-splitter](https://www.npmjs.com/package/dbgate-query-splitter) - Librería para dividir archivos SQL
- [Font Awesome](https://fontawesome.com/) - Iconos
- [Express.js](https://expressjs.com/) - Framework web
- [Multer](https://github.com/expressjs/multer) - Middleware para archivos
