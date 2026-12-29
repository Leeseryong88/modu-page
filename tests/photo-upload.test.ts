import { afterEach, describe, expect, it, vi } from "vitest";
import sharp from "sharp";
import { canPrepareTogether, inspectPhoto, photoSize, prepareImage, prepareImageDetails } from "@/lib/image-client";
import { ORIGINAL_BYTES, PHOTO_EDGE, UPLOAD_BYTES } from "@/lib/photo-limits";

const fakeCameraPhoto = async () => {
  const jpeg = await sharp({create:{width:80,height:120,channels:3,background:"blue"}}).jpeg().toBuffer();
  return new File([new Uint8Array(jpeg)],"phone.JPG",{ type:"image/jpeg" });
};
afterEach(()=>vi.unstubAllGlobals());

describe("사진 최적화",()=>{
  it("30MB까지 선택할 수 있고 원본 제한 초과는 디코딩 전에 알린다", async()=>{
    const photo=await fakeCameraPhoto();
    const boundary = new File([photo,new Uint8Array(ORIGINAL_BYTES-photo.size)],"edge.jpg");
    expect(await inspectPhoto(boundary)).toMatchObject({width:80,height:120,heic:false});
    await expect(inspectPhoto(new File([boundary,"!"],"too-big.jpg"))).rejects.toThrow("30MB");
    await expect(inspectPhoto(new File([],"empty.png"))).rejects.toThrow("내용이 없는");
  });
  it("작은 파일 두세 장만 함께 준비하고 고해상도, 손상된 사진은 따로 읽는다", async()=>{
    const small = await fakeCameraPhoto();
    expect(await canPrepareTogether([small, small])).toBe(true);
    expect(await canPrepareTogether([small, small, small])).toBe(true);
    expect(await canPrepareTogether([small, small, small, small])).toBe(false);
    expect(await canPrepareTogether([small, new File(["invalid"], "photo.jpg")])).toBe(false);
    expect(await canPrepareTogether([small, new File([small, new Uint8Array(1_000_000)], "big.jpg")])).toBe(false);
    const header = Uint8Array.from([137,80,78,71,13,10,26,10,0,0,0,13,73,72,68,82,...new Array(24).fill(0)]);
    const view = new DataView(header.buffer);
    view.setUint32(16,1800); view.setUint32(20,1200);
    const medium = new File([header],"medium.png");
    expect(await canPrepareTogether([medium, medium, medium])).toBe(false);
    expect(await canPrepareTogether([medium, small, medium])).toBe(true);
    view.setUint32(16,5000);
    expect(await canPrepareTogether([new File([header],"large.png"), small])).toBe(false);
  });
  it("이름이나 MIME으로 위장한 SVG를 디코더에 전달하지 않는다",async()=>{
    await expect(inspectPhoto(new File(["<svg/>"],"camera.HEIC",{type:"image/heic"}))).rejects.toThrow("JPG");
  });
  it("고해상도 사진은 비율을 유지하고 작은 이미지는 확대하지 않는다",()=>{
    expect(photoSize(8200,6200)).toEqual({width:PHOTO_EDGE,height:2420});
    expect(photoSize(2400,3200)).toEqual({width:2400,height:3200});
    expect(photoSize(1,4000)).toEqual({width:1,height:PHOTO_EDGE});
  });
  it("5천만 화소를 넘는 이미지도 선택할 수 있고 6,400만 화소 초과는 미리 차단한다",async()=>{
    const header=Uint8Array.from([137,80,78,71,13,10,26,10,0,0,0,13,73,72,68,82,...new Array(24).fill(0)]);
    const view=new DataView(header.buffer);
    view.setUint32(16,8200);view.setUint32(20,6200);
    expect(await inspectPhoto(new File([header],"test.png"))).toMatchObject({width:8200,height:6200});
    view.setUint32(20,8200);
    await expect(inspectPhoto(new File([header],"test.png"))).rejects.toThrow("6,400만");
  });
  it("전송 한도를 넘을 때만 원본에서 품질과 크기를 조정하고 메모리를 반환한다",async()=>{
    const bitmap={width:5500,height:4000,close:vi.fn()};
    const qualities:number[]=[];
    const context={drawImage:vi.fn()};
    const canvas={width:0,height:0,getContext:()=>context,toBlob:(cb:(blob:Partial<Blob>)=>void,type:string,q:number)=>{
      qualities.push(q); cb({type,size:canvas.width===PHOTO_EDGE ? UPLOAD_BYTES+1 : UPLOAD_BYTES});
    }};
    vi.stubGlobal("createImageBitmap",vi.fn().mockResolvedValue(bitmap));
    vi.stubGlobal("document",{createElement:()=>canvas});
    const { blob, width, height }=await prepareImageDetails(await fakeCameraPhoto());
    expect({width,height}).toEqual(photoSize(bitmap.width, bitmap.height, Math.floor(PHOTO_EDGE*0.85)));
    expect(blob.size).toBe(UPLOAD_BYTES);
    expect(qualities).toEqual([0.94,0.9,0.86,0.82,0.94]);
    expect(context.drawImage.mock.calls.map(args=>args[0])).toEqual([bitmap,bitmap]);
    expect(bitmap.close).toHaveBeenCalledOnce();
    expect(canvas.width).toBe(1);
  });
  it("WebP 인코딩 미지원 기기에서 큰 PNG 응답을 받으면 카메라 사진을 JPEG로 전환한다",async()=>{
    const bitmap={width:1600,height:1200,close:vi.fn()};
    const canvas={getContext:()=>({drawImage:vi.fn()}),toBlob:(cb:(blob:Partial<Blob>)=>void,type:string)=>{
      cb(type==="image/webp"?{type:"image/png",size:UPLOAD_BYTES+1}:{type,size:900000});
    }};
    vi.stubGlobal("createImageBitmap",vi.fn().mockResolvedValue(bitmap));
    vi.stubGlobal("document",{createElement:()=>canvas});
    expect((await prepareImage(await fakeCameraPhoto())).type).toBe("image/jpeg");
    expect(bitmap.close).toHaveBeenCalledOnce();
  });
});
