// Variables globales para manejar el estado de la aplicación
let selectedFile = null;
let processedFiles = [];

// Elementos del DOM
const uploadArea = document.getElementById('uploadArea');
const fileInput = document.getElementById('fileInput');
const fileInfo = document.getElementById('fileInfo');
const fileName = document.getElementById('fileName');
const fileSize = document.getElementById('fileSize');
const processBtn = document.getElementById('processBtn');
const resultsSection = document.getElementById('resultsSection');
const loadingSection = document.getElementById('loadingSection');
const errorSection = document.getElementById('errorSection');
const errorMessage = document.getElementById('errorMessage');
const filesList = document.getElementById('filesList');
const totalStatements = document.getElementById('totalStatements');
const totalFiles = document.getElementById('totalFiles');
const downloadAllBtn = document.getElementById('downloadAllBtn');

// Inicializar la aplicación cuando se carga la página
document.addEventListener('DOMContentLoaded', function() {
    initializeApp();
});

/**
 * Inicializa la aplicación configurando los event listeners
 * Esta función configura todos los eventos necesarios para la funcionalidad de drag & drop
 * y manejo de archivos
 */
function initializeApp() {
    // Configurar drag and drop para el área de subida
    uploadArea.addEventListener('dragover', handleDragOver);
    uploadArea.addEventListener('dragleave', handleDragLeave);
    uploadArea.addEventListener('drop', handleDrop);
    uploadArea.addEventListener('click', () => fileInput.click());

    // Configurar el input de archivo
    fileInput.addEventListener('change', handleFileSelect);

    // Configurar el botón de procesar
    processBtn.addEventListener('click', processFile);

    // Configurar el botón de descargar todos
    downloadAllBtn.addEventListener('click', downloadAllFiles);
}

/**
 * Maneja el evento dragover para mostrar feedback visual
 * @param {DragEvent} e - Evento de arrastrar sobre
 */
function handleDragOver(e) {
    e.preventDefault();
    uploadArea.classList.add('drag-over');
}

/**
 * Maneja el evento dragleave para remover el feedback visual
 * @param {DragEvent} e - Evento de salir del área de arrastre
 */
function handleDragLeave(e) {
    e.preventDefault();
    uploadArea.classList.remove('drag-over');
}

/**
 * Maneja el evento drop para procesar archivos arrastrados
 * @param {DragEvent} e - Evento de soltar archivo
 */
function handleDrop(e) {
    e.preventDefault();
    uploadArea.classList.remove('drag-over');
    
    const files = e.dataTransfer.files;
    if (files.length > 0) {
        handleFile(files[0]);
    }
}

/**
 * Maneja la selección de archivo desde el input
 * @param {Event} e - Evento de cambio del input
 */
function handleFileSelect(e) {
    const file = e.target.files[0];
    if (file) {
        handleFile(file);
    }
}

/**
 * Procesa un archivo seleccionado y muestra la información
 * @param {File} file - Archivo seleccionado
 */
function handleFile(file) {
    // Validar tipo de archivo
    if (!isValidFile(file)) {
        showError('Por favor selecciona un archivo SQL válido (.sql o .txt)');
        return;
    }

        // Validar tamaño del archivo (máximo 1GB)
    if (file.size > 1024 * 1024 * 1024) {
      showError('El archivo es demasiado grande. Máximo 1GB permitido.');
      return;
    }

    selectedFile = file;
    displayFileInfo(file);
    hideAllSections();
    showSection(fileInfo);
}

/**
 * Valida si el archivo es de tipo SQL válido
 * @param {File} file - Archivo a validar
 * @returns {boolean} - True si el archivo es válido
 */
function isValidFile(file) {
    const validTypes = ['text/plain', 'application/sql'];
    const validExtensions = ['.sql', '.txt'];
    
    // Verificar tipo MIME
    if (validTypes.includes(file.type)) {
        return true;
    }
    
    // Verificar extensión del archivo
    const fileName = file.name.toLowerCase();
    return validExtensions.some(ext => fileName.endsWith(ext));
}

/**
 * Muestra la información del archivo seleccionado
 * @param {File} file - Archivo seleccionado
 */
function displayFileInfo(file) {
    fileName.textContent = file.name;
    fileSize.textContent = formatFileSize(file.size);
}

/**
 * Formatea el tamaño del archivo en formato legible
 * @param {number} bytes - Tamaño en bytes
 * @returns {string} - Tamaño formateado
 */
function formatFileSize(bytes) {
    if (bytes === 0) return '0 Bytes';
    
    const k = 1024;
    const sizes = ['Bytes', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
}

/**
 * Procesa el archivo SQL subiéndolo al servidor
 * Esta función envía el archivo al servidor para que sea dividido en lotes
 */
async function processFile() {
    if (!selectedFile) {
        showError('No hay archivo seleccionado');
        return;
    }

    hideAllSections();
    showSection(loadingSection);

    try {
        const formData = new FormData();
        formData.append('sqlFile', selectedFile);
        
        // Obtener el tamaño máximo del paquete desde el input
        const maxPacketSize = document.getElementById('maxPacketSize').value;
        formData.append('maxPacketSize', maxPacketSize);

        const response = await fetch('/upload', {
            method: 'POST',
            body: formData
        });

        const result = await response.json();

        if (response.ok) {
            processedFiles = result.files;
            displayResults(result);
        } else {
            throw new Error(result.error || 'Error procesando el archivo');
        }
    } catch (error) {
        console.error('Error:', error);
        showError(error.message || 'Error al procesar el archivo');
    }
}

/**
 * Muestra los resultados del procesamiento
 * @param {Object} result - Resultado del procesamiento del servidor
 */
function displayResults(result) {
    totalStatements.textContent = `${result.totalStatements} declaraciones`;
    totalFiles.textContent = `${result.files.length} archivos`;

    // Limpiar lista anterior
    filesList.innerHTML = '';

    // Crear elementos para cada archivo
    result.files.forEach((file, index) => {
        const fileItem = createFileItem(file, index);
        filesList.appendChild(fileItem);
    });

    hideAllSections();
    showSection(resultsSection);
    resultsSection.classList.add('fade-in');
}

/**
 * Crea un elemento HTML para mostrar un archivo individual
 * @param {Object} file - Información del archivo
 * @param {number} index - Índice del archivo
 * @returns {HTMLElement} - Elemento HTML del archivo
 */
function createFileItem(file, index) {
    const fileItem = document.createElement('div');
    fileItem.className = 'file-item fade-in';
    fileItem.style.animationDelay = `${index * 0.1}s`;

    const sizeClass = getFileSizeClass(file.size);
    
    fileItem.innerHTML = `
        <div class="file-item-info">
            <i class="fas fa-file-code"></i>
            <span>${file.filename}</span>
            <span class="${sizeClass}">${formatFileSize(file.size)}</span>
        </div>
        <button class="download-btn" onclick="downloadFile('${file.url}', '${file.filename}')">
            <i class="fas fa-download"></i>
            Descargar
        </button>
    `;

    return fileItem;
}

/**
 * Determina la clase CSS basada en el tamaño del archivo
 * @param {number} size - Tamaño del archivo en bytes
 * @returns {string} - Clase CSS para el tamaño
 */
function getFileSizeClass(size) {
    if (size < 1024) return 'file-size-small';
    if (size < 10240) return 'file-size-medium';
    return 'file-size-large';
}

/**
 * Descarga un archivo individual
 * @param {string} url - URL del archivo
 * @param {string} filename - Nombre del archivo
 */
function downloadFile(url, filename) {
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
}

/**
 * Descarga todos los archivos procesados
 * Esta función descarga todos los archivos divididos uno por uno
 */
function downloadAllFiles() {
    if (processedFiles.length === 0) {
        showError('No hay archivos para descargar');
        return;
    }

    // Descargar archivos con un pequeño delay para evitar bloqueos del navegador
    processedFiles.forEach((file, index) => {
        setTimeout(() => {
            downloadFile(file.url, file.filename);
        }, index * 100);
    });
}

/**
 * Muestra una sección específica y oculta las demás
 * @param {HTMLElement} section - Sección a mostrar
 */
function showSection(section) {
    section.style.display = 'block';
}

/**
 * Oculta todas las secciones de la aplicación
 */
function hideAllSections() {
    [fileInfo, resultsSection, loadingSection, errorSection].forEach(section => {
        section.style.display = 'none';
    });
}

/**
 * Muestra un mensaje de error
 * @param {string} message - Mensaje de error a mostrar
 */
function showError(message) {
    errorMessage.textContent = message;
    hideAllSections();
    showSection(errorSection);
}

/**
 * Reinicia la aplicación al estado inicial
 * Esta función limpia todos los datos y vuelve al estado inicial
 */
function resetApp() {
    selectedFile = null;
    processedFiles = [];
    fileInput.value = '';
    hideAllSections();
    
    // Limpiar clases CSS
    uploadArea.classList.remove('drag-over');
    resultsSection.classList.remove('fade-in');
    
    // Mostrar solo el área de subida
    showSection(uploadArea.parentElement);
}
