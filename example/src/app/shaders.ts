import { horizon, focal, waveCount } from './sailing';

/** Full-screen triangle. UV (0,0) is at the top left of the painting. */
export const screen = `#version 300 es
out vec2 uv;
void main(){
  vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);
  gl_Position=vec4(p*2.-1.,0.,1.);
  uv=vec2(p.x,1.-p.y);
}`;

const common = `
precision highp float;
uniform float time, ratio, wind, night;
uniform highp int effect; // 0 calm, 1 rain, 2 snow, 3 thunder, 4 low cloud
uniform vec2 breath;
uniform vec3 cursor; // aspect-corrected x, y, interaction time
out vec4 color;
float hash(vec2 p){
  vec3 q=fract(p.xyx*vec3(.1031,.1030,.0973));
  q+=dot(q,q.yzx+33.33);
  return fract((q.x+q.y)*q.z);
}
float sq(float v) {return v*v;}
`;
export const lake =
  '#version 300 es\n' +
  common +
  `
in vec2 uv;
uniform sampler2D painting, sloop;
uniform vec4 boat, waves[${waveCount}];
uniform float wake, lift;
const float horizon=${horizon}, focal=${focal};
vec2 lakePoint(vec2 p){
  return vec2(p.x-.5*ratio,focal)/(p.y-horizon);
}
vec4 sailAt(vec2 offset) {
  float c=cos(boat.w), s=sin(boat.w);
  vec2 local=mat2(c,-s,s,c)*offset;
  vec2 st=(local+vec2(.5,1.125))*vec2(1.,.8);
  return texture(sloop,st);
}
uniform float water, glass, shore;
float noise(vec2 p){
  vec2 f=fract(p); f=f*f*(3.-2.*f);
  vec2 i=floor(p);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),
             mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);
}

// One surface drop per cell, with a bright meniscus and a falling trail.
vec4 bead(vec2 pos,float grid, float speed) {
  vec2 p=pos*grid;
  float stream=hash(vec2(floor(p.x),9.2));
  p.y-=stream*103.+time*speed*(.45+stream)+sin(time*2.+stream*16.)*.11;
  vec2 id=floor(p), f=fract(p)-.5;
  float n=hash(id);
  f.x+=sin(id.y*2.+n*9.)*.29;
  f.y+=n*.45-.22;
  float radius=.055+.126*hash(id+73.);
  vec2 local=f*vec2(1.,.8)/radius;
  float r=length(local);
  float mask=1.-smoothstep(.82,1.,r);
  float shine=exp(-19.*dot(local-vec2(-.26,.53),local-vec2(-.26,.53)));
  float edge=smoothstep(.57,.98,r);
  float a=mask*step(.40,n);
  return vec4(local*a,shine*a,edge*a);
}
void main() {
  vec2 q=uv; vec2 pos=uv*vec2(ratio,1.);
  bool rain=effect==1||effect==3;
  float t=time*(.7+wind*.046);
  vec4 drops=vec4(0.);
  if(rain && glass>0.) {
    drops=bead(pos,28.,1.16)+bead(pos,57.,.29)*.65+bead(pos,91.,0.)*.35;
    float wipe=1.-smoothstep(.02,.13,length(pos-cursor.xy));
    drops*=1.-wipe*exp(-max(0.,time-cursor.z)*.62);
    q+=drops.xy*.029;
  }
  vec2 screenPos=q*vec2(ratio,1.);
  vec2 local=(screenPos-boat.xy)/boat.z;
  vec3 shade;
  float d=q.y-shore;
  if (d>=0.) {
    float z=d/(1.-shore);
    float v=max(.003,d);
    // Ripple frequencies project onto a horizontal surface and compress in the distance.
    vec2 p=vec2(pos.x*8./(.45+z),log(v+.024)*64.);
    float n=noise(p+vec2(-t*1.1,t*2.7))-.5;
    float a=noise(p*vec2(3.7,2.4)+vec2(t*1.9,-t*3.1))-.5;
    float b=noise(p*vec2(7.7,4.7)+t*3.8)-.5;
    float r=(n*.72+a*.47+b*.31)*water;
    float swell=sin(pos.x*14.+z*28.-time*5.-breath.y*8.+n*1.8);
    r+=water*abs(breath.x)*(swell*.53+a+b*.76);
    // Intersect view rays with the lake. Waves expand in XZ, including off axis.
    vec2 world=lakePoint(screenPos);
    float footprint=max(length(dFdx(world)),length(dFdy(world)));
    float visibility=1.-smoothstep(.021,.079,footprint);
    float ripple=0.;
    for(int i=0;i<${waveCount};i++){
      vec4 source=waves[i];
      float age=time-source.z;
      if(source.w==0. || age<0. || age>2.4) continue;
      vec2 offset=world-source.xy;
      float radius=age*.55;
      if(dot(offset,offset)>sq(radius+.28)) continue;
      float dist=length(offset);
      float u=dist-radius+n*.019+a*.009;
      float packet=exp(-sq((u+.055)/(.112+age*.042)));
      float phase=u*68.-u*u*55.;
      ripple+=source.w*packet*cos(phase)*smoothstep(0.,.049,dist)*exp(-1.45*age);
    }
    ripple*=water*visibility*smoothstep(0.,.012,d);
    vec2 hull=world-lakePoint(boat.xy+vec2(0.,lift));
    float trail=length(hull*vec2(.6,1.));
    float foam=sin(trail*58.-time*4.)*exp(-trail*3.1)*(.13+.44*wake)*water*exp(-lift*90.);
    r+=.38*ripple+foam;
    float distortion=(.006+z*.156)*r;
    vec2 u=vec2(q.x+distortion*.44/ratio,shore-abs(d*1.24+distortion)-.0018);
    vec3 source=texture(painting,u).rgb;
    vec3 deep=mix(vec3(.029,.125,.159),vec3(.016,.052,.098),night);
    shade=mix(source*vec3(.73,.85,.96),deep,.16+.65*z);
    shade+=vec3(.25,.36,.48)*(.082+r*.16)*(1.-z*.7);
    shade+=water*abs(breath.x)*vec3(.29,.50,.66)*smoothstep(.48,1.,r+.28*swell);
    shade+=max(0.,r-.36)*vec3(.18,.21,.23);
    shade+=vec3(.24,.32,.38)*max(0.,ripple+foam)-vec3(.13,.14,.15)*max(0.,-ripple);
    if(rain && water>0.){
      vec2 rings=world*3.6;
      float age=fract(t*1.12+hash(floor(rings))*7.);
      float l=length(fract(rings)-.5);
      shade+=.09*visibility*(1.-smoothstep(.005,.063,abs(l-age*.47)))*(1.-age);
    }
    // Mirror about the waterline. The reflected sail breaks up with the lake normals.
    vec3 surface=shade;
    float depth=max(0.,local.y);
    vec2 reflected=vec2(local.x+r*(.08+.39*depth),-depth*1.13+r*.105);
    vec4 mirror=sailAt(reflected);
    shade=mix(shade,mirror.rgb*vec3(.78,.89,.98),
      mirror.a*step(0.,local.y)*.64*exp(-depth*1.8));
    shade*=1.-.56*exp(-sq(local.x*2.7)-sq(local.y*23.));
    shade+=vec3(.77,.85,.92)*(.16+.48*wake)*exp(-sq((local.y+.008-r*.04)*87.)-sq(local.x*2.1));
    shade=mix(surface,shade,exp(-lift*120.));
  } else shade=texture(painting,q).rgb;

  vec4 sail=sailAt(local);
  shade=mix(shade,sail.rgb*mix(vec3(1.),vec3(.91,.83,.77),night),sail.a);
  if(effect==4 || rain) {
    float mist=noise(pos*vec2(3.,12.)-vec2(time*.03,0.));
    float altitude=exp(-sq((q.y-.58)*9.));
    shade=mix(shade,vec3(.64,.74,.79),mist*altitude*(rain?.17:.54));
  }
  if(effect==3){
    float age=mod(time+7.,10.4);
    float strike=exp(-sq((age-.45)*4.1))+.29*exp(-sq((age-1.)*7.));
    shade+=strike*vec3(.31,.38,.51)*(1.-uv.y);
  }
  shade*=1.-.38*drops.w;
  shade+=drops.z*.7+drops.y*.13;
  shade+=(hash(gl_FragCoord.xy)-.5)*.021;
  color=vec4(shade,1.);
}`;

// Instanced screen-space quads. Each particle has a repeatable speed, drag and depth.
export const particles =
  '#version 300 es\n' +
  common.replace('out vec4 color;', '') +
  `
out vec2 local;
out float opacity;
void main(){
  vec2 corners[6]=vec2[](vec2(-1,-1),vec2(1,-1),vec2(1,1),vec2(1,1),vec2(-1,1),vec2(-1,-1));
  local=corners[gl_VertexID];
  float id=float(gl_InstanceID);
  float z=hash(vec2(id,3.8));
  float seed=hash(vec2(id,29.3));
  vec2 p=vec2(hash(vec2(id,4.)),seed);
  vec2 size;
  float drift=clamp(wind*.035+.05,.08,.51);
  float skew=0.;
  float t=time;
  if(effect==1 || effect==3){
    float speed=.59+z*1.21;
    if(effect==3)drift+=.14;
    p+=t*speed*vec2(-drift/(ratio+.14),1.);
    size=vec2(.00036+.00063*z,.006+.023*z*z);
    skew=-drift+breath.x*1.34;
    opacity=.12+.48*z;
  } else if(effect==2) {
    p+=vec2((sin(t*(.4+seed*.26)+id)*.046-drift*t*.13)/(ratio+.14),t*(.033+.097*z));
    size=vec2(.00096+.0034*z*z);
    opacity=.41+.55*seed;
  } else {
    p=vec2(p.x+.02*sin(id+t*.42),.59+p.y*.33+sin(id+t*.62)*.046);
    size=vec2(.0013+.003*z);
    opacity=(.31+.3*sin(t*(1.+z)+7.*id))*(.38+night*.62);
  }
  float velocity=effect==1||effect==3 ? .59+z*1.21 : .08+z*.44;
  p.x+=breath.y*1.34*velocity/(ratio+.14);
  p.y+=sin(id+t*3.)*breath.x*.033;
  p=fract(p)*vec2(ratio+.14,1.14)-.07;
  vec2 offset=p-cursor.xy;
  float dist=length(offset);
  p+=offset/(dist+.001)*.083*(1.-smoothstep(0.,.162,dist))*exp(-max(0.,time-cursor.z)*1.3);
  p+=size*local+vec2(skew*size.y*local.y,0.);
  gl_Position=vec4(p.x/ratio*2.-1.,1.-p.y*2.,0.,1.);
}`;

export const flakes = `#version 300 es
precision highp float;
uniform highp int effect;
in vec2 local;
in float opacity;
out vec4 color;
void main(){
  float a=1.-smoothstep(.12,1.,length(local));
  if(effect==1||effect==3)a=(1.-abs(local.x))*(1.+local.y)*.52;
  vec3 hue=effect==2?vec3(.97,.98,1.):((effect==1||effect==3)?vec3(.74,.87,1.):vec3(1.,.81,.48));
  color=vec4(hue,a*opacity);
}`;
