// Surface slopes from the LOLA height map: east and north rise over run, stored as 127.5 + slope * 204.
// Input is 4096 x 2048 little-endian uint16 in half metres. Steps are in scripts/assets/moon-lroc.txt.
#include <stdio.h>
#include <stdlib.h>
#include <math.h>
int main(int c,char**v){int W=4096,H=2048;size_t n=(size_t)W*H;unsigned short*h=malloc(n*2);
FILE*f=fopen(v[1],"rb");if(fread(h,2,n,f)!=n)return 1;fclose(f);unsigned char*x=malloc(n),*y=malloc(n);
double R=1737400,d=M_PI/H;long clip=0;double mx=0;
for(int j=0;j<H;j++){double lat=(0.5-(j+.5)/H)*M_PI,cl=fmax(cos(lat),.02);int u=j?j-1:0,b=j<H-1?j+1:j;
for(int i=0;i<W;i++){double e=(h[j*W+(i+1)%W]-h[j*W+(i+W-1)%W])*.5/(2*d*cl*R),q=(h[u*W+i]-h[b*W+i])*.5/((b-u)*d*R);
if(fabs(e)>mx)mx=fabs(e);if(fabs(e)>.625||fabs(q)>.625)clip++;
x[j*W+i]=fmin(255,fmax(0,rint(127.5+e*204)));y[j*W+i]=fmin(255,fmax(0,rint(127.5+q*204)));}}
f=fopen(v[2],"wb");fwrite(x,1,n,f);fclose(f);f=fopen(v[3],"wb");fwrite(y,1,n,f);fclose(f);printf("max %f clipped %ld\n",mx,clip);}
