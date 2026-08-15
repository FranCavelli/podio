# Podio

Bot de Discord que arma un podio con el elo real de League of Legends de las cuentas que le cargues.
Genera una imagen con los tres primeros en escalones y la tabla completa abajo: elo de soloQ, elo de
flex, victorias/derrotas, winrate y hace cuánto que cada uno jugó su última soloQ, su última flex y
su última partida de cualquier cosa.

El ranking se ordena solo por colas clasificatorias: soloQ por defecto, o flex si se lo pedís.

![Ejemplo del podio](docs/ejemplo.png)

## Comandos

| Comando | Qué hace |
|---|---|
| `/agregar riot_id:Fran#LAS [region]` | Suma una cuenta al ranking. Región por defecto: LAS. |
| `/quitar riot_id:Fran#LAS` | La saca. Tiene autocompletado. |
| `/lista` | Muestra las cuentas cargadas. |
| `/podio [cola] [refrescar]` | Genera la imagen. `cola` = Solo/Dúo o Flexible. `refrescar:true` ignora la caché. |
| `/diario activar:true [hora] [cola]` | Publica el podio solo, una vez por día, en el canal donde corrés el comando. `hora` de 0 a 23 (por defecto 21). |

Cada servidor tiene su propio ranking.

## Instalación

```bash
git clone https://github.com/FranCavelli/podio.git
cd podio
npm install
cp .env.example .env
```

Después completá el `.env` con estos tres valores:

**`DISCORD_APP_ID` y `DISCORD_TOKEN`** — en el [Developer Portal](https://discord.com/developers/applications):
*New Application*, el Application ID sale en *General Information* y el token en *Bot → Reset Token*.
No necesita ningún Privileged Gateway Intent porque solo usa comandos de barra.

**`RIOT_API_KEY`** — en [developer.riotgames.com](https://developer.riotgames.com). La Development Key
de la home sirve para probar pero **vence cada 24 horas**; para dejarlo corriendo en serio conviene
pedir una Personal API Key en *Register Product*.

Para invitar el bot, con permisos de enviar mensajes, insertar enlaces y adjuntar archivos:

```
https://discord.com/api/oauth2/authorize?client_id=TU_APP_ID&permissions=51200&scope=bot%20applications.commands
```

Y a correr:

```bash
npm start
```

Los comandos se registran por servidor al arrancar, así que aparecen al instante.

## Ver el diseño sin tokens

```bash
npm run test-render                 # soloQ
node src/test-render.js flex        # flex
```

Escribe `podio-test.png` con ocho jugadores inventados, de Hierro a Aspirante. No gasta pedidos a Riot.

## Arranque automático en Windows

Hay una tarea programada que lo levanta al iniciar sesión, sin ventana de consola:

```
Tarea PodioBot -> wscript run-podio-hidden.vbs -> run-podio.cmd (bucle) -> node src/index.js
```

```powershell
Get-Content data\bot.log -Tail 30 -Encoding UTF8   # ver qué está haciendo
.\stop-podio.cmd                                   # apagarlo
Start-ScheduledTask -TaskName PodioBot             # prenderlo
```

Para apagarlo va `stop-podio.cmd`, no `Stop-ScheduledTask`: el `.vbs` termina apenas lanza el `.cmd`,
así que el Programador de tareas cree que la tarea ya no corre y su Stop no mata nada.

Para crear la tarea desde cero:

```powershell
$accion = New-ScheduledTaskAction -Execute 'wscript.exe' -Argument '"C:\ruta\a\podio\run-podio-hidden.vbs"'
$trigger = New-ScheduledTaskTrigger -AtLogOn -User "$env:USERDOMAIN\$env:USERNAME"
$trigger.Delay = 'PT30S'
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -ExecutionTimeLimit ([TimeSpan]::Zero) -MultipleInstances IgnoreNew
Register-ScheduledTask -TaskName 'PodioBot' -Action $accion -Trigger $trigger -Settings $settings
```

## Cosas para tener en cuenta

**Límites de Riot.** La key de desarrollo permite 100 pedidos cada 2 minutos y cada jugador cuesta
unos 6 (elo, perfil y sus últimas 3 partidas). Hay un limitador interno que frena los pedidos en vez
de comerse un 429, y las respuestas se cachean 10 minutos (`CACHE_TTL_SEGUNDOS`). Los timestamps de
partidas ya consultadas quedan guardados para siempre, porque una partida jugada no cambia más.

**El "hace cuánto"** sale del historial real (match-v5), no del perfil. Riot guarda unos 2 años; si
alguien no jugó nada en ese lapso aparece `—`.

**Los emblemas de rango** se bajan solos de Community Dragon la primera vez y quedan en `assets/`.
Los crest chicos de la tabla se rasterizan de los SVG, porque en PNG falta el de esmeralda y meter el
emblema grande en su lugar cantaba muchísimo. Si no hay internet para bajarlos, la imagen se genera
igual, sin emblemas.

**Sin clasificar** va siempre último. Los desempates son elo, después diferencia de victorias,
después orden alfabético.

**El podio no penaliza inactividad**: alguien con el rango planchado hace tres meses igual sale
primero si tiene el elo más alto. Para eso están las columnas de "última".

## Stack

Node 20+, [discord.js](https://discord.js.org) y [@napi-rs/canvas](https://github.com/Brooooooklyn/canvas)
para generar la imagen. Sin base de datos: los jugadores y la config se guardan en `data/jugadores.json`.
