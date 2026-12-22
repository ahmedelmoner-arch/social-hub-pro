import {z} from 'zod';

export const platforms = [
  ['Facebook','facebook.com','#1877f2','f'],['Facebook Pages','facebook.com/pages','#1877f2','f'],
  ['Messenger','messenger.com','#0866ff','↗'],['Meta Business Suite','business.facebook.com','#0866ff','∞'],
  ['Instagram','instagram.com','#d94682','◎'],['TikTok','tiktok.com','#20212a','♪'],
  ['TikTok Studio','tiktok.com/tiktokstudio','#20212a','♪'],['YouTube','youtube.com','#f13949','▶',true],
  ['YouTube Studio','studio.youtube.com','#f13949','▶',true],['LinkedIn','linkedin.com','#0a66c2','in'],
  ['LinkedIn Company Pages','linkedin.com/company/setup/new/','#0a66c2','in'],
  ['X (Twitter)','x.com','#242532','𝕏'],['WhatsApp Web','web.whatsapp.com','#139f65','◉'],
  ['Telegram Web','web.telegram.org','#229ed9','➤'],['Threads','threads.com','#242532','@'],
  ['Pinterest','pinterest.com','#c42040','p'],['Snapchat Web','web.snapchat.com','#775c00','◇'],
  ['Reddit','reddit.com','#e04b24','●'],['Discord','discord.com/app','#5865f2','♟'],
  ['Gmail','mail.google.com','#d3473d','M',true],['Custom','','#6654e8','↗']
].map(([name, host, color, icon, external]) => ({name:String(name),url:host ? 'https://'+host : '',color:String(color),icon:String(icon),external:Boolean(external)}));

export function webUrl(value) {
  try {
    const url = new URL(value);
    return ['http:','https:'].includes(url.protocol) && !url.username && !url.password ? url : null;
  } catch { return null; }
}

export function externalOnly(value) {
  const hostname = webUrl(value)?.hostname.toLowerCase().replace(/\.$/, '') ?? '';
  return ['accounts.google.com','mail.google.com','youtube.com','youtu.be','youtube-nocookie.com'].some(domain =>
    hostname === domain || hostname.endsWith('.' + domain));
}

export function accountDestination(account) {
  const url=webUrl(account.url);
  if(!url)return null;
  const confidential=/^(?:access_token|id_token|refresh_token|client_secret|password|passwd|api_key)$/i;
  const fragment=new URLSearchParams(url.hash.slice(1));
  if([...url.searchParams.keys(),...fragment.keys()].some(name=>confidential.test(name)))return null;
  if(account.platform==='Custom'){
    return url.protocol==='https:'||['localhost','127.0.0.1','[::1]'].includes(url.hostname)?url:null;
  }
  const platform=platforms.find(item=>item.name===account.platform);
  if(!platform?.url||url.protocol!=='https:'||url.port)return null;
  const platformHost=new URL(platform.url).hostname;
  const family=platformHost==='business.facebook.com'?'facebook.com':
    platformHost==='studio.youtube.com'?'youtube.com':platformHost;
  const domains=[family,...(family==='x.com'?['twitter.com']:family==='threads.com'?['threads.net']:[])];
  const hostname=url.hostname.replace(/\.$/,'');
  return domains.some(domain=>hostname===domain||hostname.endsWith('.'+domain))?url:null;
}

export function prefersSystemBrowser(account){
  return account.openMode==='browser'||externalOnly(account.url);
}

export const partition = id => 'persist:social-hub-' + z.uuid().parse(id);

const short = z.string().trim().max(100);
export const accountSchema = z.object({
  id:z.uuid(), name:short.min(1), group:short, url:z.string().max(2048).refine(webUrl),
  platform:z.enum(platforms.map(platform => platform.name)), color:z.string().regex(/^#[0-9a-f]{6}$/i),
  icon:z.string().trim().max(8), favorite:z.boolean(), muted:z.boolean(),
  publishPreference:z.enum(['manual','automatic-requested']).optional(),
  openMode:z.enum(['browser','isolated']).optional()
});
export const contentSchema = z.object({
  id:z.uuid(), kind:z.enum(['draft','caption','hashtags','reply']), title:short.min(1),
  body:z.string().max(50000), date:z.string().regex(/^(\d{4}-\d{2}-\d{2})?$/),
  scheduledAt:z.iso.datetime().optional(),
  suggestedAt:z.iso.datetime().optional(),
  pinned:z.boolean().optional(),
  publishedAt:z.iso.datetime().optional(),
  reviewStatus:z.enum(['pending','needs-revision','approved']).optional(),
  reviewNote:z.string().trim().max(1000).optional(),
  remindMinutes:z.union([z.literal(0),z.literal(15),z.literal(30),z.literal(60),z.literal(1440)]).optional(),
  images:z.array(z.object({id:z.uuid(),name:z.string().min(1).max(240),mime:z.enum([
    'image/jpeg','image/png','image/webp','image/gif','video/mp4','video/quicktime','video/webm'
  ]).optional()})).max(12)
    .refine(items=>new Set(items.map(item=>item.id)).size===items.length).optional(),
  targets:z.array(z.object({
    accountId:z.uuid(), mode:z.enum(['manual','automatic-requested']), published:z.boolean()
  })).max(1000).refine(items=>new Set(items.map(item=>item.accountId)).size===items.length).optional()
});
export const stateSchema = z.object({
  accounts:z.array(accountSchema).refine(accounts => new Set(accounts.map(a=>a.id)).size===accounts.length),
  content:z.array(contentSchema),
  settings:z.object({
    language:z.enum(['en','ar']), theme:z.enum(['light','dark','system']), compact:z.boolean(),
    notifications:z.boolean(), focus:z.boolean(), suspend:z.boolean(), startup:z.boolean(), tray:z.boolean()
  })
});
export const initialState = stateSchema.parse({accounts:[],content:[],settings:{
  language:'en',theme:'light',compact:false,notifications:false,focus:false,suspend:true,startup:false,tray:false
}});

export function mergeLegacyAccounts(synced,local){
  const ids=new Set(synced.map(account=>account.id));
  return [...synced,...local.filter(account=>!ids.has(account.id))];
}
