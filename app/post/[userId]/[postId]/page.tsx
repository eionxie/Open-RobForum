import { PostDetail } from "@/components/post-detail";

export default async function PostPage({ params }: { params: Promise<{ userId: string; postId: string }> }) {
  const { userId, postId } = await params;
  return <PostDetail userId={userId} postId={postId} />;
}
