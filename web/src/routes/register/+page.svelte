<script lang="ts">
  import AuthForm from '#lib/AuthForm.svelte';
  let { data } = $props();
</script>

<svelte:head><title>Make an account | Trivium</title></svelte:head>
<AuthForm mode="register" next={data.next} />
