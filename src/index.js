// Bot de Discord: /agregar, /quitar, /lista, /podio, /diario
import './log.js'; // primero: engancha console.log al archivo de log
import { tomarCandado } from './lock.js';
import {
  AttachmentBuilder,
  Client,
  EmbedBuilder,
  Events,
  GatewayIntentBits,
  MessageFlags,
  REST,
  Routes,
  SlashCommandBuilder,
} from 'discord.js';
import { DEFAULT_PLATFORM, PLATFORMS, QUEUES, parseRiotId, rankLabel } from './lol.js';
import { buildRanking } from './ranking.js';
import { renderPodio } from './render.js';
import { getAccount, getSummoner, RiotError } from './riot.js';
import {
  addPlayer,
  getConfig,
  guildsConDiario,
  listPlayers,
  removePlayer,
  setConfig,
} from './store.js';

const TOKEN = process.env.DISCORD_TOKEN;
const APP_ID = process.env.DISCORD_APP_ID;

if (!TOKEN || !APP_ID) {
  console.error(
    'Falta DISCORD_TOKEN y/o DISCORD_APP_ID en el .env. Mirá el README para saber de dónde sacarlos.',
  );
  process.exit(1);
}

// Discord solo permite 25 opciones por lista: mostramos las regiones más usadas.
const REGION_CHOICES = Object.entries(PLATFORMS)
  .slice(0, 25)
  .map(([value, { label }]) => ({ name: label, value }));

const commands = [
  new SlashCommandBuilder()
    .setName('agregar')
    .setDescription('Agrega una cuenta al ranking (por Riot ID, ej: Fran#LAS)')
    .addStringOption((o) =>
      o
        .setName('riot_id')
        .setDescription('Riot ID completo con el numeral, ej: Fran#LAS')
        .setRequired(true),
    )
    .addStringOption((o) =>
      o
        .setName('region')
        .setDescription('Región de la cuenta (por defecto LAS)')
        .addChoices(...REGION_CHOICES),
    ),

  new SlashCommandBuilder()
    .setName('quitar')
    .setDescription('Saca una cuenta del ranking')
    .addStringOption((o) =>
      o
        .setName('riot_id')
        .setDescription('Riot ID o nombre de la cuenta a sacar')
        .setRequired(true)
        .setAutocomplete(true),
    ),

  new SlashCommandBuilder().setName('lista').setDescription('Muestra las cuentas cargadas'),

  new SlashCommandBuilder()
    .setName('diario')
    .setDescription('Publica el podio solo, una vez por día, en este canal')
    .addBooleanOption((o) =>
      o.setName('activar').setDescription('true para activarlo, false para apagarlo').setRequired(true),
    )
    .addIntegerOption((o) =>
      o
        .setName('hora')
        .setDescription('A qué hora publicarlo, 0 a 23 (por defecto 21)')
        .setMinValue(0)
        .setMaxValue(23),
    )
    .addStringOption((o) =>
      o
        .setName('cola')
        .setDescription('Con qué cola se ordena el podio diario (por defecto Solo/Dúo)')
        .addChoices(
          { name: 'Solo/Dúo', value: 'RANKED_SOLO_5x5' },
          { name: 'Flexible 5v5', value: 'RANKED_FLEX_SR' },
        ),
    ),

  new SlashCommandBuilder()
    .setName('podio')
    .setDescription('Arma el podio con el elo real de todos')
    .addStringOption((o) =>
      o
        .setName('cola')
        .setDescription('Con qué cola se ordena el podio (por defecto Solo/Dúo)')
        .addChoices(
          { name: 'Solo/Dúo', value: 'RANKED_SOLO_5x5' },
          { name: 'Flexible 5v5', value: 'RANKED_FLEX_SR' },
        ),
    )
    .addBooleanOption((o) =>
      o
        .setName('refrescar')
        .setDescription('Ignora la caché y vuelve a pedirle todo a Riot (más lento)'),
    ),
].map((c) => c.toJSON());

const client = new Client({ intents: [GatewayIntentBits.Guilds] });
const rest = new REST({ version: '10' }).setToken(TOKEN);

async function registerCommands(guildId) {
  try {
    await rest.put(Routes.applicationGuildCommands(APP_ID, guildId), { body: commands });
  } catch (err) {
    console.error(`No pude registrar los comandos en el servidor ${guildId}:`, err.message);
  }
}

client.once(Events.ClientReady, async (c) => {
  console.log(`Conectado como ${c.user.tag}`);
  for (const [guildId, guild] of c.guilds.cache) {
    await registerCommands(guildId);
    console.log(`Comandos listos en: ${guild.name}`);
  }
  if (c.guilds.cache.size === 0) {
    console.log('El bot todavía no está en ningún servidor. Invitalo con el link del README.');
  }

  const diarios = guildsConDiario();
  if (diarios.length) {
    console.log(
      `Podio diario activo en ${diarios.length} servidor(es): ` +
        diarios.map((d) => `${String(d.config.diarioHora ?? 21).padStart(2, '0')}:00`).join(', '),
    );
  }
  chequearDiario();
  setInterval(chequearDiario, 60_000);
});

client.on(Events.GuildCreate, (guild) => registerCommands(guild.id));

async function cmdAgregar(interaction) {
  const input = interaction.options.getString('riot_id', true);
  const platform = interaction.options.getString('region') ?? DEFAULT_PLATFORM;

  const parsed = parseRiotId(input);
  if (!parsed) {
    await interaction.reply({
      content:
        'Ese Riot ID no tiene el formato correcto. Va con numeral y tag, por ejemplo: `Fran#LAS` o `Hide on bush#KR1`.',
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  await interaction.deferReply();

  const account = await getAccount(parsed.gameName, parsed.tagLine, platform);
  if (!account) {
    await interaction.editReply(
      `No existe la cuenta **${parsed.gameName}#${parsed.tagLine}**. Fijate que el nombre y el tag estén tal cual salen en el cliente.`,
    );
    return;
  }

  const summoner = await getSummoner(account.puuid, platform);
  if (!summoner) {
    await interaction.editReply(
      `La cuenta **${account.gameName}#${account.tagLine}** existe, pero no tiene datos de LoL en ${PLATFORMS[platform].label}. ` +
        'Probá de nuevo eligiendo la región correcta en la opción `region`.',
    );
    return;
  }

  const result = addPlayer(interaction.guildId, {
    gameName: account.gameName,
    tagLine: account.tagLine,
    platform,
    puuid: account.puuid,
    iconId: summoner.profileIconId,
    level: summoner.summonerLevel,
    addedBy: interaction.user.id,
    addedAt: new Date().toISOString(),
  });

  if (result === 'duplicado') {
    await interaction.editReply(`**${account.gameName}#${account.tagLine}** ya estaba en la lista.`);
    return;
  }

  const total = listPlayers(interaction.guildId).length;
  await interaction.editReply(
    `Agregado **${account.gameName}#${account.tagLine}** (${PLATFORMS[platform].label}, nivel ${summoner.summonerLevel}). ` +
      `Ya van ${total}. Tirá \`/podio\` cuando quieras verlo.`,
  );
}

async function cmdQuitar(interaction) {
  const query = interaction.options.getString('riot_id', true);
  const result = removePlayer(interaction.guildId, query);

  if (!result) {
    await interaction.reply({
      content: `No encontré a **${query}** en la lista. Mirá \`/lista\` para ver cómo están cargados.`,
      flags: MessageFlags.Ephemeral,
    });
    return;
  }
  if (result.ambiguo) {
    const opciones = result.ambiguo.map((p) => `\`${p.gameName}#${p.tagLine}\``).join(', ');
    await interaction.reply({
      content: `Hay más de uno con ese nombre: ${opciones}. Pasame el Riot ID completo.`,
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  const p = result.removed;
  await interaction.reply(`Saqué a **${p.gameName}#${p.tagLine}** del ranking.`);
}

async function cmdLista(interaction) {
  const players = listPlayers(interaction.guildId);
  if (!players.length) {
    await interaction.reply(
      'Todavía no hay nadie cargado. Usá `/agregar riot_id:Nombre#TAG` para empezar.',
    );
    return;
  }

  const lineas = players.map(
    (p, i) =>
      `**${i + 1}.** ${p.gameName}#${p.tagLine} · ${p.platform.toUpperCase()}` +
      (p.level ? ` · nivel ${p.level}` : ''),
  );

  const embed = new EmbedBuilder()
    .setColor(0xc8a34a)
    .setTitle(`Cuentas en el ranking (${players.length})`)
    .setDescription(lineas.join('\n').slice(0, 4000))
    .setFooter({ text: 'El orden acá es el de carga, no el del podio.' });

  await interaction.reply({ embeds: [embed] });
}

// Arma el mensaje del podio (texto + imagen) listo para enviar.
async function armarPodio(guildId, players, { queueType, fresh, prefijo = '🏆' }) {
  const rows = await buildRanking(guildId, players, { queueType, fresh });
  const png = await renderPodio(rows, { queueType });
  const file = new AttachmentBuilder(png, { name: 'podio.png' });

  const primero = rows[0];
  const lider = primero?.entry
    ? `**${primero.player.gameName}** va primero en ${QUEUES[queueType]} con ${rankLabel(primero.entry)}.`
    : `Nadie tiene clasificatoria de ${QUEUES[queueType]} todavía.`;

  const fallidos = rows.filter((r) => r.error);
  const nota = fallidos.length
    ? `\n⚠️ No pude consultar a ${fallidos.length}: ${fallidos
        .map((r) => r.player.gameName)
        .join(', ')}.`
    : '';

  return { content: `${prefijo} ${lider}${nota}`, files: [file] };
}

async function cmdPodio(interaction) {
  const queueType = interaction.options.getString('cola') ?? 'RANKED_SOLO_5x5';
  const fresh = interaction.options.getBoolean('refrescar') ?? false;
  const players = listPlayers(interaction.guildId);

  if (!players.length) {
    await interaction.reply(
      'No hay nadie en el ranking todavía. Cargá gente con `/agregar riot_id:Nombre#TAG`.',
    );
    return;
  }

  await interaction.deferReply();
  const mensaje = await armarPodio(interaction.guildId, players, { queueType, fresh });
  await interaction.editReply(mensaje);
}

// Clave de día local, para saber si ya publicamos hoy.
function hoyClave() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

async function cmdDiario(interaction) {
  const activar = interaction.options.getBoolean('activar', true);

  if (!activar) {
    setConfig(interaction.guildId, { diarioCanal: null });
    await interaction.reply('Apagué el podio diario. Podés seguir usando `/podio` cuando quieras.');
    return;
  }

  const hora = interaction.options.getInteger('hora') ?? 21;
  const queueType = interaction.options.getString('cola') ?? 'RANKED_SOLO_5x5';

  setConfig(interaction.guildId, {
    diarioCanal: interaction.channelId,
    diarioHora: hora,
    diarioCola: queueType,
    diarioUltimo: hoyClave(), // hoy ya cuenta como hecho: el primero sale mañana
  });

  await interaction.reply(
    `Listo: todos los días a las ${String(hora).padStart(2, '0')}:00 publico acá el podio de ` +
      `${QUEUES[queueType]} con datos frescos. El primero sale mañana. ` +
      'Si la compu estaba apagada a esa hora, lo publico en cuanto se prenda.',
  );
}

// Corre cada minuto. Si la compu estuvo apagada a la hora pactada, publica en el primer chequeo.
async function chequearDiario() {
  const hoy = hoyClave();
  const ahora = new Date().getHours();

  for (const { guildId, config, players } of guildsConDiario()) {
    if (config.diarioUltimo === hoy) continue;
    if (ahora < (config.diarioHora ?? 21)) continue;
    if (!players.length) continue;

    try {
      const canal = await client.channels.fetch(config.diarioCanal);
      const mensaje = await armarPodio(guildId, players, {
        queueType: config.diarioCola ?? 'RANKED_SOLO_5x5',
        fresh: true,
        prefijo: '📅 **Podio del día** —',
      });
      await canal.send(mensaje);
      setConfig(guildId, { diarioUltimo: hoy });
      console.log(`Podio diario publicado en ${canal.guild?.name ?? guildId} (#${canal.name}).`);
    } catch (err) {
      setConfig(guildId, { diarioUltimo: hoy }); // marcamos el día para no repetir el error cada minuto

      console.error(`No pude publicar el podio diario en ${guildId}:`, err.message);
    }
  }
}

async function autocompleteQuitar(interaction) {
  const focused = interaction.options.getFocused().toLowerCase();
  const players = listPlayers(interaction.guildId);
  const opciones = players
    .map((p) => `${p.gameName}#${p.tagLine}`)
    .filter((full) => full.toLowerCase().includes(focused))
    .slice(0, 25)
    .map((full) => ({ name: full, value: full }));
  await interaction.respond(opciones);
}

const handlers = {
  agregar: cmdAgregar,
  quitar: cmdQuitar,
  lista: cmdLista,
  podio: cmdPodio,
  diario: cmdDiario,
};

client.on(Events.InteractionCreate, async (interaction) => {
  try {
    if (interaction.isAutocomplete()) {
      if (interaction.commandName === 'quitar') await autocompleteQuitar(interaction);
      return;
    }
    if (!interaction.isChatInputCommand()) return;
    if (!interaction.guildId) {
      await interaction.reply('Estos comandos funcionan dentro de un servidor, no por privado.');
      return;
    }

    const handler = handlers[interaction.commandName];
    if (handler) await handler(interaction);
  } catch (err) {
    console.error('Error atendiendo la interacción:', err);
    const msg =
      err instanceof RiotError
        ? `❌ ${err.message}`
        : '❌ Se rompió algo al procesar el comando. Mirá la consola del bot para el detalle.';
    try {
      if (interaction.deferred || interaction.replied) await interaction.editReply(msg);
      else await interaction.reply({ content: msg, flags: MessageFlags.Ephemeral });
    } catch {
      // la interacción ya expiró
    }
  }
});

try {
  await tomarCandado();
} catch {
  console.log(
    'Ya hay otra instancia del bot corriendo, así que este proceso se cierra. ' +
      '(Para apagar la que está activa: stop-podio.cmd)',
  );
  process.exit(9); // 9 = el run-podio.cmd sabe que no tiene que reintentar
}

client.login(TOKEN);
