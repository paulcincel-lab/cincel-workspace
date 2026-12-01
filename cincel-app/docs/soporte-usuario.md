# Cómo reportar un problema o sugerir una mejora

Documento de la Biblioteca (Empresa, Manual de la empresa). Es el texto para
quien usa Cincel; el contenido se publica como cualquier documento de la
Biblioteca: se sube a Drive y se agrega como enlace de la sección Empresa
(ver "Publicarlo en la Biblioteca" al final).

## Dónde se reporta

Desde cualquier pantalla, abre **Soporte** en el menú. También puedes pedírselo
a Chavita: describe el problema o la idea y ella lo registra como solicitud.

## Qué tipo elegir

- **Problema:** algo que no funciona o funciona distinto a lo esperado.
- **Mejora:** algo que ya funciona pero podría ser mejor.
- **Pregunta:** no sabes cómo hacer algo.

## Qué escribir

1. Un título corto que diga qué pasó o qué quieres.
2. Lo que esperabas y lo que ocurrió. Si es un problema, los pasos para
   repetirlo.
3. La pantalla donde ocurrió. Adjunta una captura si ayuda.

## Qué pasa después

1. Tu solicitud queda en **Mis solicitudes** con estado Abierta.
2. Un administrador la revisa. Puede pedirte más datos, rechazarla con una
   razón o aprobarla.
3. Si se aprueba, se publica en el tablero de desarrollo y su estado se
   actualiza solo (En curso, Resuelta). Recibes un aviso en cada cambio.

Puedes comentar tu solicitud y ver su historial en cualquier momento. Solo tú
y los administradores ven tus solicitudes, salvo que se publiquen.

## Publicarlo en la Biblioteca

1. Sube este texto como documento de Drive con el título "Manual de la empresa
   - Cómo reportar un problema o sugerir una mejora".
2. En Biblioteca, Empresa, agrega el enlace en la sección Empresa. El título
   que empieza con "Manual de la empresa" lo agrupa en ese documento.
3. Mantén vigente el estado del enlace; márcalo obsoleto si el flujo cambia.

## Nota para operación (GitHub)

- `GITHUB_PAT`: token fine-grained limitado solo al repositorio de
  `GITHUB_REPO`, con permiso **Issues: read and write** y nada más. La
  publicación de una solicitud crea el issue (escritura) y el trabajo de
  sincronización lee el estado de los issues publicados (lectura).
- `GITHUB_REPO`: `owner/repo`.
- Dónde definirlos: en el `.env` del servicio de la app (ver `.env.example` y
  `docs/deployment.md`), igual que el resto de secretos; reinicia el servicio
  tras cambiarlos. El trabajo de sincronización usa las mismas variables.
- Mientras `GITHUB_PAT` no esté definido, `SOPORTE_GITHUB_ENABLED` permanece en
  `false` y las solicitudes no se publican a GitHub.
