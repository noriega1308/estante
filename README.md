# Estante · Control de préstamos de equipo

![Pruebas](https://github.com/noriega1308/estante/actions/workflows/tests.yml/badge.svg)

Estante es una app web para llevar el registro de préstamos de equipo en un laboratorio, biblioteca o departamento: laptops, proyectores, cámaras, libros, etc. Sirve para saber **qué hay, quién se llevó qué, cuándo lo tiene que regresar y quién va atrasado**.

**Demo en línea:** https://estante-phi.vercel.app

![Panel principal](docs/panel.png)

## Qué hace

- **Inventario**: cada artículo recibe un código consecutivo (`EQ-001`, `EQ-002`…). Se puede buscar por código, nombre, número de serie o persona, y filtrar por categoría y estado (disponible, prestado o en mantenimiento).
- **Préstamos**: se registra quién se lleva el artículo (nombre y matrícula), la fecha de entrega y notas opcionales.
- **Devoluciones**: al regresar el artículo queda disponible otra vez. Si regresó dañado, se manda directo a mantenimiento.
- **Atrasos**: la app calcula los días de atraso, los marca en naranja y los cuenta en el menú.
- **Panel**: gráfica de dona con el estado del equipo, porcentaje de devoluciones a tiempo, lista de lo que está por entregar con una barra del tiempo que lleva cada préstamo, actividad reciente, gráfica de los últimos 7 días y uso por categoría.
- **Etiquetas con código de barras**: cada artículo tiene su etiqueta con código de barras CODE128 (se puede escanear) y se puede imprimir desde el detalle.
- **Detalle del artículo**: al dar clic en un artículo se abre un panel lateral con su etiqueta, datos, quién lo tiene y su historial.
- **Búsqueda rápida** con `Ctrl + K` para encontrar artículos, personas o acciones. Atajos: `N` para un préstamo nuevo y `/` para buscar.
- **Tema claro y oscuro**, y diseño adaptado a celular.
- **Exportación a CSV** de todos los préstamos (se abre bien en Excel).
- Los datos se guardan en un archivo JSON, así que no se pierden al reiniciar.

### Reglas que valida

| Regla | Mensaje |
|---|---|
| El artículo necesita nombre | `El artículo necesita un nombre` |
| No se repiten números de serie | `Ya hay un artículo con el número de serie …` |
| No se presta algo que ya está prestado | `EQ-001 ya está prestado` |
| Se necesita nombre y matrícula | `Falta el nombre de quien pide el préstamo` |
| La fecha de entrega no puede ser pasada ni de más de 30 días | `La fecha de devolución no puede ser en el pasado` |
| Máximo 3 préstamos activos por persona | `L22050711 ya tiene 3 préstamos activos` |
| No se presta algo en mantenimiento | `EQ-005 está en mantenimiento` |
| No se borra un artículo prestado | `No se puede borrar un artículo prestado` |

| Inventario con etiquetas | Detalle del artículo |
|---|---|
| ![Inventario](docs/inventario.png) | ![Detalle](docs/detalle.png) |

![Nuevo préstamo](docs/nuevo-prestamo.png)

## Tecnologías

| Parte | Herramienta |
|---|---|
| Servidor y API | Node.js + Express |
| Interfaz | HTML, CSS y JavaScript sin frameworks (gráficas en SVG) |
| Códigos de barras | [JsBarcode](https://github.com/lindell/JsBarcode) |
| Pruebas | `node:test`, el runner que ya trae Node |
| Integración continua | GitHub Actions |
| Contenedor | Docker (imagen `node:22-alpine`) |

## Estructura

```
estante/
├── src/
│   ├── server.js      # arranca el servidor
│   ├── app.js         # rutas de la API
│   ├── inventory.js   # lógica de artículos, préstamos y atrasos
│   ├── store.js       # guarda los datos en JSON
│   └── seed.js        # inventario de ejemplo para la primera vez
├── public/            # interfaz (index.html, styles.css, app.js)
├── test/              # pruebas automatizadas
├── .github/workflows/ # flujo de GitHub Actions
└── Dockerfile
```

## Requisitos

- [Git](https://git-scm.com/downloads)
- [Node.js 20 o más nuevo](https://nodejs.org/), que ya trae `npm`. Para revisar la versión: `node -v`
- [Docker Desktop](https://www.docker.com/products/docker-desktop/), solo para correrlo en contenedor. Después de instalarlo hay que **abrir Docker Desktop** y esperar a que diga que está corriendo.

## Correr la app en tu computadora

```bash
git clone https://github.com/noriega1308/estante.git
cd estante
npm install
npm start
```

Debe aparecer `Estante corriendo en http://localhost:3000`. Abre esa dirección en el navegador.

La primera vez se carga un inventario de ejemplo con 16 artículos. Los datos se guardan en `data/estante.json`; si borras ese archivo, la app empieza de cero. Para arrancar sin el inventario de ejemplo:

```bash
# Git Bash / Linux / Mac
SEED=false npm start

# PowerShell
$env:SEED="false"; npm start
```

## Pruebas

Desde la carpeta `estante`:

```bash
npm test
```

Se ejecutan 20 pruebas en dos archivos:

- `test/inventory.test.js`: alta de artículos, artículo sin nombre, serie repetida, préstamo válido, préstamo de algo ya prestado, datos faltantes, fechas inválidas, límite de 3 préstamos, mantenimiento, devoluciones, cálculo de días de atraso (con un reloj falso para "adelantar" días) y guardar/cargar.
- `test/api.test.js`: levanta el servidor y hace peticiones reales a la API, incluyendo el flujo completo de prestar y devolver y la descarga del CSV.

Resultado esperado:

```
ℹ tests 20
ℹ pass 20
ℹ fail 0
```

## GitHub Actions

El flujo [`.github/workflows/tests.yml`](.github/workflows/tests.yml) se ejecuta en cada `push` a `main` y en cada pull request:

1. **test**: instala dependencias con `npm ci` y corre `npm test` en Node 20 y Node 22.
2. **docker**: si pasan las pruebas, construye la imagen, levanta el contenedor y revisa que `/api/health` responda.

Los resultados se ven en la pestaña **Actions** del repositorio.

## Docker

Desde la carpeta `estante` (con Docker Desktop abierto):

```bash
# construir la imagen
docker build -t estante .

# correr el contenedor
docker run -d --name estante -p 8080:3000 -v estante-data:/app/data estante
```

Abre http://localhost:8080. El volumen `estante-data` guarda los datos aunque borres el contenedor.

Comandos útiles:

```bash
docker ps                               # ver que esté corriendo
docker logs estante                     # mensajes del servidor
curl localhost:8080/api/health          # debe responder {"ok":true}
docker stop estante && docker rm estante   # detenerlo y borrarlo
```

Si el puerto 8080 está ocupado, cambia el primer número, por ejemplo `-p 9090:3000`.

La imagen usa la zona horaria `America/Monterrey` para que los atrasos se calculen con la fecha local. Se puede cambiar con `-e TZ=America/Mexico_City`.

## Deploy en Vercel

La app también está publicada en Vercel. Para Vercel hay dos archivos extra:

- `api/index.js` exporta la app de Express como una función de Vercel.
- `vercel.json` manda las rutas `/api/*` y `/vendor/*` a esa función. La carpeta `public/` la sirve Vercel directamente.

Para publicarla desde la carpeta `estante`:

```bash
npm i -g vercel     # solo la primera vez
vercel login
vercel              # despliegue de prueba (preview)
vercel --prod       # producción
```

**Importante:** en Vercel solo se puede escribir en `/tmp`, así que los préstamos registrados en la versión publicada se pueden borrar cuando la función se reinicia. Sirve para demostrar la app; para guardar datos de forma permanente conviene correrla con Docker o usar una base de datos.

## API

| Método | Ruta | Descripción |
|---|---|---|
| GET | `/api/health` | Revisa que el servidor esté vivo |
| GET | `/api/stats` | Totales, atrasos y actividad de la semana |
| GET | `/api/items?q=&category=&status=` | Inventario con filtros |
| POST | `/api/items` | `{ "name": "Laptop HP", "category": "Laptop", "serial": "X1" }` |
| PATCH | `/api/items/:id` | `{ "maintenance": true }` |
| DELETE | `/api/items/:id` | Borra un artículo que no esté prestado |
| GET | `/api/items/:id/history` | Préstamos de un artículo |
| GET | `/api/loans?active=true` | Préstamos (activos o devueltos) |
| POST | `/api/loans` | `{ "itemId": 1, "borrower": "Ana", "studentId": "L22050711", "dueDate": "2026-12-20" }` |
| POST | `/api/loans/:id/return` | `{ "notes": "", "damaged": false }` |
| GET | `/api/loans.csv` | Descarga el historial en CSV |

Los errores de validación responden `400` con un mensaje, por ejemplo `{"error":"EQ-001 ya está prestado"}`.

## Variables de entorno

| Variable | Default | Para qué |
|---|---|---|
| `PORT` | `3000` | Puerto del servidor |
| `DATA_FILE` | `data/estante.json` | Dónde se guardan los datos |
| `SEED` | `true` | `false` para empezar sin inventario de ejemplo |
| `TZ` | la del sistema | Zona horaria para calcular atrasos |

## Problemas comunes

- **`docker: error during connect`**: Docker Desktop no está abierto.
- **`Error: listen EADDRINUSE`**: el puerto ya está en uso; usa otro, por ejemplo `PORT=4000 npm start`.
- **Las horas o los "hace X min" salen raros**: revisa que el reloj de Windows esté sincronizado (Configuración → Hora e idioma → Sincronizar ahora). La app calcula los tiempos con la hora del servidor y la del navegador, y si la de tu computadora está adelantada se nota.

---

Proyecto integrador final.
